#include "native.h"
#include <bcrypt.h>
#include <shellapi.h>
#include <array>
#include <sstream>
#include "package_meta.h"

namespace fs=std::filesystem;
fs::path LongPath(const fs::path& value){auto path=fs::absolute(value).wstring();if(path.rfind(L"\\\\?\\",0)==0)return value;if(path.rfind(L"\\\\",0)==0)return fs::path(L"\\\\?\\UNC\\"+path.substr(2));return fs::path(L"\\\\?\\"+path);}
class Digest{
  BCRYPT_ALG_HANDLE alg_=nullptr;BCRYPT_HASH_HANDLE hash_=nullptr;std::vector<unsigned char> object_;
public:
  Digest(){
    Check(BCryptOpenAlgorithmProvider(&alg_,BCRYPT_SHA256_ALGORITHM,nullptr,0),"無法初始化 SHA-256");
    DWORD size=0,read=0;Check(BCryptGetProperty(alg_,BCRYPT_OBJECT_LENGTH,reinterpret_cast<PUCHAR>(&size),sizeof(size),&read,0),"無法準備 SHA-256");
    object_.resize(size);Check(BCryptCreateHash(alg_,&hash_,object_.data(),size,nullptr,0,0),"無法建立 SHA-256");
  }
  void Add(const char* data,size_t size){Check(BCryptHashData(hash_,reinterpret_cast<PUCHAR>(const_cast<char*>(data)),static_cast<ULONG>(size),0),"SHA-256 計算失敗");}
  std::string Finish(){std::array<unsigned char,32> out{};Check(BCryptFinishHash(hash_,out.data(),32,0),"SHA-256 結算失敗");std::string hex;const char* h="0123456789abcdef";for(auto c:out){hex+=h[c>>4];hex+=h[c&15];}return hex;}
  ~Digest(){if(hash_)BCryptDestroyHash(hash_);if(alg_)BCryptCloseAlgorithmProvider(alg_,0);}
};
std::string FileHash(const fs::path& path){
  std::ifstream file(LongPath(path),std::ios::binary);if(!file)throw std::runtime_error("無法讀取元件以驗證完整性");Digest digest;std::array<char,131072> bytes;
  while(file){file.read(bytes.data(),bytes.size());digest.Add(bytes.data(),static_cast<size_t>(file.gcount()));}if(!file.eof())throw std::runtime_error("讀取元件失敗");return digest.Finish();
}
bool Valid(const fs::path& root){
  auto fail=[&root](const std::string& reason){std::ofstream(root.parent_path()/L"validation.log",std::ios::app)<<Utf8(root.filename().wstring())<<" "<<reason<<'\n';return false;};
  try{
    if(!fs::is_regular_file(LongPath(root/L"files.tsv")))return fail("缺少檔案清單");
    if(FileHash(root/L"files.tsv")!=MANIFEST_HASH)return fail("檔案清單雜湊不符");
    std::ifstream manifest(LongPath(root/L"files.tsv"),std::ios::binary);std::string line;
    if(!manifest)return fail("無法讀取檔案清單");
    while(std::getline(manifest,line)){
      if(line.size()<66||line[64]!='\t')return fail("檔案清單格式錯誤");auto relative=fs::path(Wide(line.substr(65)));
      if(relative.has_root_path()||relative.empty())return fail("檔案清單路徑錯誤");
      for(const auto& part:relative)if(part==L".."||part==L".")return fail("檔案清單含目錄跳脫");
      auto file=LongPath(root/relative);if(fs::is_symlink(file)||!fs::is_regular_file(file))return fail("缺少元件："+line.substr(65));
      if(FileHash(file)!=line.substr(0,64))return fail("元件雜湊不符："+line.substr(65));
    }
    return manifest.eof()&&!manifest.bad();
  }catch(const std::exception& e){return fail(e.what());}
}
std::wstring Arg(const std::wstring& value){
  std::wstring out=L"\"";size_t slashes=0;
  for(wchar_t c:value){if(c==L'\\'){slashes++;continue;}if(c==L'"')out.append(slashes*2+1,L'\\');else out.append(slashes,L'\\');slashes=0;out+=c;}
  out.append(slashes*2,L'\\');return out+L'"';
}
DWORD Run(const fs::path& executable,const std::wstring& args,const fs::path& cwd,bool hidden,DWORD timeout){
  STARTUPINFOW si{sizeof(si)};if(hidden){si.dwFlags=STARTF_USESHOWWINDOW;si.wShowWindow=SW_HIDE;}
  HANDLE log=nullptr;
  if(hidden){
    SECURITY_ATTRIBUTES attributes{sizeof(attributes),nullptr,TRUE};
    log=CreateFileW(LongPath(cwd/L"extract.log").c_str(),GENERIC_WRITE,FILE_SHARE_READ,&attributes,CREATE_ALWAYS,FILE_ATTRIBUTE_NORMAL,nullptr);
    if(log==INVALID_HANDLE_VALUE)throw std::runtime_error("無法建立元件解壓紀錄");
    si.dwFlags|=STARTF_USESTDHANDLES;si.hStdOutput=log;si.hStdError=log;
  }
  PROCESS_INFORMATION pi{};std::wstring line=Arg(executable.wstring())+L" "+args;
  auto started=CreateProcessW(executable.c_str(),line.data(),nullptr,nullptr,hidden,hidden?CREATE_NO_WINDOW:0,nullptr,cwd.c_str(),&si,&pi);
  if(log)CloseHandle(log);
  if(!started)throw std::runtime_error("無法啟動內附元件");
  CloseHandle(pi.hThread);DWORD wait=WaitForSingleObject(pi.hProcess,timeout);DWORD code=1;
  if(wait!=WAIT_OBJECT_0){TerminateProcess(pi.hProcess,1);CloseHandle(pi.hProcess);throw std::runtime_error("內附元件執行逾時");}
  GetExitCodeProcess(pi.hProcess,&code);CloseHandle(pi.hProcess);return code;
}
struct Lock{
  HANDLE handle=nullptr;
  Lock(){auto name=Wide(std::string("Local\\EbookCode-Ultralight-")+PAYLOAD_HASH);handle=CreateMutexW(nullptr,FALSE,name.c_str());if(!handle)throw std::runtime_error("無法建立元件準備鎖");auto wait=WaitForSingleObject(handle,180000);if(wait!=WAIT_OBJECT_0&&wait!=WAIT_ABANDONED)throw std::runtime_error("等待元件準備逾時");}
  ~Lock(){if(handle){ReleaseMutex(handle);CloseHandle(handle);}}
};
void Within(const fs::path& parent,const fs::path& path){
  auto rel=fs::absolute(path).lexically_normal().lexically_relative(fs::absolute(parent).lexically_normal());
  if(rel.empty()||rel.is_absolute())throw std::runtime_error("快取路徑無效");for(const auto& part:rel)if(part==L"..")throw std::runtime_error("快取路徑超出元件資料夾");
}
fs::path Prepare(const fs::path& self,const fs::path& parent){
  auto base=parent/L"EbookCodeData/Ultralight";fs::create_directories(base);Lock lock;
  auto target=base/Wide(std::string("runtime-")+PAYLOAD_HASH.substr(0,16));Within(base,target);
  std::ofstream log(base/L"bootstrap.log",std::ios::app);
  if(Valid(target)){log<<"cache-hit "<<PAYLOAD_HASH<<'\n';return target;}
  auto stage=base/(L"stage-"+std::to_wstring(GetCurrentProcessId())+L"-"+std::to_wstring(GetTickCount64()));Within(base,stage);fs::create_directory(stage);
  std::ifstream input(self,std::ios::binary);input.seekg(-24,std::ios::end);uint64_t offset=0,length=0;char magic[8];
  input.read(reinterpret_cast<char*>(&offset),8);input.read(reinterpret_cast<char*>(&length),8);input.read(magic,8);
  auto size=fs::file_size(self);
  if(!input||memcmp(magic,"EBC7Z001",8)!=0||size<24||offset>size-24||length!=size-offset-24)throw std::runtime_error("EXE 封裝資料不完整");
  input.seekg(offset);auto archive=stage/L"payload.7z";std::ofstream payload(archive,std::ios::binary);std::array<char,131072> bytes;
  while(length){size_t n=static_cast<size_t>(std::min<uint64_t>(length,bytes.size()));input.read(bytes.data(),n);if(!input)throw std::runtime_error("讀取內嵌元件失敗");payload.write(bytes.data(),n);if(!payload)throw std::runtime_error("無法寫入內嵌元件，請確認空間與權限");length-=n;}payload.close();
  if(FileHash(archive)!=PAYLOAD_HASH)throw std::runtime_error("內嵌元件 SHA-256 不符，請重新取得EXE");
  HRSRC resource=FindResourceW(nullptr,MAKEINTRESOURCEW(101),RT_RCDATA);HGLOBAL loaded=resource?LoadResource(nullptr,resource):nullptr;
  if(!loaded)throw std::runtime_error("缺少內嵌解壓器");
  auto decoder=stage/L"7zdec.exe";std::ofstream decoderFile(decoder,std::ios::binary);decoderFile.write(static_cast<const char*>(LockResource(loaded)),SizeofResource(nullptr,resource));decoderFile.close();if(!decoderFile)throw std::runtime_error("無法準備內嵌解壓器");
  // ASCII 相對檔名避免 SDK 解壓器以 ANSI argv 解析使用者的 Unicode／長路徑。
  if(Run(decoder,L"x payload.7z",stage,true,180000)!=0||!Valid(stage))throw std::runtime_error("解壓或元件驗證失敗；既有書籍與設定保留");
  fs::remove(archive);fs::remove(decoder);
  if(fs::exists(target)){auto old=base/(target.filename().wstring()+L"-incomplete-"+std::to_wstring(GetTickCount64()));Within(base,old);fs::rename(target,old);}
  fs::rename(stage,target);log<<"cache-prepared "<<PAYLOAD_HASH<<'\n';return target;
}
int wmain(int argc,wchar_t** argv){
  bool verify=false;for(int i=1;i<argc;i++)if(std::wstring(argv[i])==L"--verify-only")verify=true;
  try{
    wchar_t module[32768];DWORD n=GetModuleFileNameW(nullptr,module,32768);if(!n||n>=32768)throw std::runtime_error("無法取得EXE 路徑");
    fs::path self(module),root=self.parent_path();auto initial=fs::current_path();auto runtime=Prepare(self,root);if(verify)return 0;
    SetEnvironmentVariableW(L"EBOOKCODE_PORTABLE_ROOT",root.c_str());std::wstring args;
    for(int i=1;i<argc;i++){std::wstring value=argv[i];if(value!=L"--test")value=(initial/fs::path(value)).lexically_normal().wstring();args+=Arg(value)+L" ";}
    return static_cast<int>(Run(runtime/L"EbookCode-Ultralight.exe",args,runtime,false,INFINITE));
  }catch(const std::exception& e){
    std::ofstream("ultralight-bootstrap-error.log",std::ios::app)<<e.what()<<'\n';
    if(!verify)MessageBoxW(nullptr,Wide(e.what()).c_str(),L"Ebook Code啟動失敗",MB_OK|MB_ICONERROR);return 1;
  }
}
