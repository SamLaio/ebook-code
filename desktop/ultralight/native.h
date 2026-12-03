#pragma once
#include <windows.h>
#include <commdlg.h>
#include <filesystem>
#include <string>
#include <vector>
#include <stdexcept>
#include <mutex>
#include <thread>
#include <fstream>
#include <deque>
#include <condition_variable>

inline std::wstring Wide(const std::string& s){
  if(s.empty())return {};
  int n=MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,s.data(),static_cast<int>(s.size()),nullptr,0);
  if(!n)throw std::runtime_error("無效 UTF-8");
  std::wstring out(n,L'\0');MultiByteToWideChar(CP_UTF8,0,s.data(),static_cast<int>(s.size()),out.data(),n);return out;
}
inline std::string Utf8(const std::wstring& s){
  int n=WideCharToMultiByte(CP_UTF8,0,s.data(),static_cast<int>(s.size()),nullptr,0,nullptr,nullptr);
  std::string out(n,'\0');WideCharToMultiByte(CP_UTF8,0,s.data(),static_cast<int>(s.size()),out.data(),n,nullptr,nullptr);return out;
}
inline std::string Quote(const std::string& s){
  std::string out="\"";for(unsigned char c:s){if(c=='"'||c=='\\'){out+='\\';out+=c;}else if(c<32){char b[7];sprintf_s(b,"\\u%04x",c);out+=b;}else out+=c;}return out+'"';
}
inline void Check(HRESULT hr,const char* message){if(FAILED(hr))throw std::runtime_error(std::string(message)+" ("+std::to_string(static_cast<unsigned long>(hr))+")");}
inline std::filesystem::path PortableRoot(){
  wchar_t value[32768];DWORD n=GetEnvironmentVariableW(L"EBOOKCODE_PORTABLE_ROOT",value,32768);
  if(!n)return std::filesystem::current_path();
  if(n>=32768||!std::filesystem::path(value).is_absolute())throw std::runtime_error("可攜目錄無效");
  return std::filesystem::path(value);
}
inline std::string ReadPreferences(){
  auto path=PortableRoot()/L"EbookCodeData/ultralight-preferences.json";
  if(!std::filesystem::exists(path))return "{}";
  if(std::filesystem::file_size(path)>1024*1024)throw std::runtime_error("偏好設定過大，原檔保留");
  std::ifstream file(path,std::ios::binary);if(!file)throw std::runtime_error("無法讀取偏好設定");return std::string(std::istreambuf_iterator<char>(file),{});
}
inline bool WritePreferences(const std::string& value){
  if(value.size()>1024*1024)throw std::runtime_error("偏好設定過大");
  auto root=PortableRoot()/L"EbookCodeData";std::filesystem::create_directories(root);
  auto file=root/L"ultralight-preferences.json",temp=root/(L"preferences-"+std::to_wstring(GetCurrentProcessId())+L".tmp");
  std::ofstream output(temp,std::ios::binary);output.write(value.data(),value.size());output.close();
  if(!output||!MoveFileExW(temp.c_str(),file.c_str(),MOVEFILE_REPLACE_EXISTING|MOVEFILE_WRITE_THROUGH))throw std::runtime_error("無法儲存偏好設定，原檔保留");return true;
}

class Backend {
  HANDLE input_=nullptr,output_=nullptr,process_=nullptr,job_=nullptr;
  std::thread reader_,writer_;std::mutex mutex_,send_mutex_;std::vector<std::string> messages_;
  std::condition_variable send_ready_;std::deque<std::string> requests_;bool stopped_=false,notified_=false;
  void Disconnected(){
    {std::lock_guard lock(send_mutex_);stopped_=true;requests_.clear();}send_ready_.notify_all();
    std::lock_guard lock(mutex_);if(!notified_){notified_=true;messages_.push_back("{\"backendClosed\":true}");}
  }
public:
  Backend(const std::wstring& book){
    SECURITY_ATTRIBUTES sa{sizeof(sa),nullptr,TRUE};HANDLE childInput=nullptr,childOutput=nullptr;
    if(!CreatePipe(&childInput,&input_,&sa,0)||!CreatePipe(&output_,&childOutput,&sa,0))throw std::runtime_error("無法建立後端管線");
    SetHandleInformation(input_,HANDLE_FLAG_INHERIT,0);SetHandleInformation(output_,HANDLE_FLAG_INHERIT,0);
    job_=CreateJobObjectW(nullptr,nullptr);JOBOBJECT_EXTENDED_LIMIT_INFORMATION limit{};limit.BasicLimitInformation.LimitFlags=JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    if(!job_||!SetInformationJobObject(job_,JobObjectExtendedLimitInformation,&limit,sizeof(limit)))throw std::runtime_error("無法建立後端程序管理");
    STARTUPINFOW si{sizeof(si)};si.dwFlags=STARTF_USESTDHANDLES|STARTF_USESHOWWINDOW;si.wShowWindow=SW_HIDE;si.hStdInput=childInput;si.hStdOutput=childOutput;
    si.hStdError=CreateFileW(L"backend.log",GENERIC_WRITE,FILE_SHARE_READ,&sa,CREATE_ALWAYS,FILE_ATTRIBUTE_NORMAL,nullptr);
    PROCESS_INFORMATION pi{};std::wstring exe=(std::filesystem::current_path()/L"ebookcode-ultralight-backend.exe").wstring();
    std::wstring line=L"\""+exe+L"\"";
    if(!book.empty()){if(book.find(L'"')!=std::wstring::npos)throw std::runtime_error("開檔路徑無效");line+=L" \""+book+L"\"";}
    BOOL ok=CreateProcessW(exe.c_str(),line.data(),nullptr,nullptr,TRUE,CREATE_NO_WINDOW|CREATE_SUSPENDED,nullptr,nullptr,&si,&pi);
    CloseHandle(childInput);CloseHandle(childOutput);CloseHandle(si.hStdError);
    if(!ok)throw std::runtime_error("無法啟動 Rust 後端");
    process_=pi.hProcess;
    if(!AssignProcessToJobObject(job_,process_)){TerminateProcess(process_,1);CloseHandle(pi.hThread);throw std::runtime_error("無法管理 Rust 後端");}
    ResumeThread(pi.hThread);CloseHandle(pi.hThread);
    reader_=std::thread([this]{
      char b[8192];DWORD read=0;std::string line;
      while(ReadFile(output_,b,sizeof(b),&read,nullptr)&&read){
        size_t start=0;
        while(start<read){
          auto end=static_cast<const char*>(memchr(b+start,'\n',read-start));
          size_t count=end?static_cast<size_t>(end-(b+start)):read-start;line.append(b+start,count);start+=count;
          if(end){std::lock_guard lock(mutex_);messages_.push_back(std::move(line));line.clear();start++;}
        }
      }
      Disconnected();
    });
    writer_=std::thread([this]{
      while(true){
        std::string line;
        {std::unique_lock lock(send_mutex_);send_ready_.wait(lock,[this]{return stopped_||!requests_.empty();});if(stopped_)return;line=std::move(requests_.front());requests_.pop_front();}
        size_t offset=0;
        while(offset<line.size()){DWORD n=0;if(!WriteFile(input_,line.data()+offset,static_cast<DWORD>(std::min<size_t>(line.size()-offset,65536)),&n,nullptr)||!n){Disconnected();return;}offset+=n;}
      }
    });
  }
  void Send(std::string line){
    line+='\n';{std::lock_guard lock(send_mutex_);if(stopped_)throw std::runtime_error("後端連線已中斷");requests_.push_back(std::move(line));}send_ready_.notify_one();
  }
  std::vector<std::string> Poll(){std::lock_guard lock(mutex_);std::vector<std::string> result;result.swap(messages_);return result;}
  ~Backend(){Disconnected();if(job_)CloseHandle(job_);if(writer_.joinable())writer_.join();if(input_)CloseHandle(input_);if(reader_.joinable())reader_.join();if(output_)CloseHandle(output_);if(process_)CloseHandle(process_);}
};

inline bool WriteClipboard(HWND owner,const std::string& text,const std::string& html){
  auto wide=Wide(text);HGLOBAL plain=GlobalAlloc(GMEM_MOVEABLE,(wide.size()+1)*sizeof(wchar_t));
  if(!plain)throw std::runtime_error("剪貼簿記憶體不足");
  auto mem=GlobalLock(plain);if(!mem){GlobalFree(plain);throw std::runtime_error("剪貼簿記憶體無法鎖定");}
  memcpy(mem,wide.c_str(),(wide.size()+1)*sizeof(wchar_t));GlobalUnlock(plain);
  HGLOBAL rich=nullptr;UINT format=0;
  if(!html.empty()){
    const std::string before="<html><body><!--StartFragment-->",after="<!--EndFragment--></body></html>";
    const char* fmt="Version:0.9\r\nStartHTML:%010u\r\nEndHTML:%010u\r\nStartFragment:%010u\r\nEndFragment:%010u\r\n";
    char header[256];sprintf_s(header,fmt,0u,0u,0u,0u);unsigned start=static_cast<unsigned>(strlen(header));
    sprintf_s(header,fmt,start,start+static_cast<unsigned>(before.size()+html.size()+after.size()),start+static_cast<unsigned>(before.size()),start+static_cast<unsigned>(before.size()+html.size()));
    std::string value=std::string(header)+before+html+after;rich=GlobalAlloc(GMEM_MOVEABLE,value.size()+1);format=RegisterClipboardFormatW(L"HTML Format");
    if(!rich||!format){if(rich)GlobalFree(rich);GlobalFree(plain);throw std::runtime_error("無法準備 HTML 剪貼簿");}
    mem=GlobalLock(rich);if(!mem){GlobalFree(rich);GlobalFree(plain);throw std::runtime_error("HTML 剪貼簿無法鎖定");}
    memcpy(mem,value.c_str(),value.size()+1);GlobalUnlock(rich);
  }
  if(!OpenClipboard(owner)){GlobalFree(plain);if(rich)GlobalFree(rich);throw std::runtime_error("剪貼簿正在使用中，請重試");}
  bool ok=EmptyClipboard()&&SetClipboardData(CF_UNICODETEXT,plain);if(ok)plain=nullptr;
  if(rich&&ok){ok=SetClipboardData(format,rich)!=nullptr;if(ok)rich=nullptr;}
  CloseClipboard();if(plain)GlobalFree(plain);if(rich)GlobalFree(rich);
  if(!ok)throw std::runtime_error("寫入剪貼簿失敗");return true;
}
inline std::string ReadClipboard(HWND owner){
  if(!OpenClipboard(owner))throw std::runtime_error("剪貼簿正在使用中，請重試");
  HANDLE data=GetClipboardData(CF_UNICODETEXT);std::wstring value;
  if(data){const auto* text=static_cast<const wchar_t*>(GlobalLock(data));if(text){value=text;GlobalUnlock(data);}}
  CloseClipboard();return Utf8(value);
}
inline std::string FileDialog(HWND owner,const std::string& kind,const std::string& initial,bool multiple){
  std::vector<wchar_t> buffer(32768,L'\0');auto name=Wide(initial);if(name.size()<buffer.size())std::copy(name.begin(),name.end(),buffer.begin());
  OPENFILENAMEW ofn{sizeof(ofn)};ofn.hwndOwner=owner;ofn.lpstrFile=buffer.data();ofn.nMaxFile=static_cast<DWORD>(buffer.size());
  ofn.lpstrFilter=L"EPUB 與資源檔案\0*.epub;*.xhtml;*.html;*.css;*.svg;*.png;*.jpg;*.jpeg;*.gif;*.ttf;*.otf;*.woff;*.woff2;*.mp3;*.m4a;*.mp4;*.webm;*.ogg;*.js;*.smil\0所有檔案\0*.*\0\0";
  ofn.Flags=OFN_EXPLORER|OFN_NOCHANGEDIR|OFN_PATHMUSTEXIST;
  if(kind=="save"){ofn.Flags|=OFN_OVERWRITEPROMPT;ofn.lpstrDefExt=L"epub";}else{ofn.Flags|=OFN_FILEMUSTEXIST;if(multiple)ofn.Flags|=OFN_ALLOWMULTISELECT;}
  if(!(kind=="save"?GetSaveFileNameW(&ofn):GetOpenFileNameW(&ofn))){if(CommDlgExtendedError())throw std::runtime_error("檔案選擇視窗失敗");return "null";}
  std::wstring first=buffer.data();auto next=buffer.data()+first.size()+1;
  if(!multiple||!*next)return multiple?"["+Quote(Utf8(first))+"]":Quote(Utf8(first));
  std::string result="[";for(auto* p=next;*p;p+=wcslen(p)+1){if(result.size()>1)result+=',';result+=Quote(Utf8((std::filesystem::path(first)/p).wstring()));}return result+"]";
}
