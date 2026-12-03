#include "native.h"
#include <chrono>
#include <iostream>
#include <fcntl.h>
#include <io.h>

int main(){try{
  wchar_t image[32768];GetModuleFileNameW(nullptr,image,32768);
  if(std::filesystem::path(image).filename()==L"ebookcode-ultralight-backend.exe"){
    _setmode(_fileno(stdout),_O_BINARY);
    // 真正的子程序與 Windows 管線；延遲讀取用來重現 UI 同步寫入的阻塞。
    Sleep(1200);std::string command;
    while(std::getline(std::cin,command)){
      if(command=="large")std::cout<<std::string(129*1024*1024,'x')<<'\n'<<std::flush;
      else std::cout<<"pong\n"<<std::flush;
    }return 0;
  }
  auto root=std::filesystem::absolute("pipe-test-"+std::to_string(GetCurrentProcessId()));std::filesystem::create_directories(root);
  std::filesystem::copy_file(image,root/L"ebookcode-ultralight-backend.exe");std::filesystem::current_path(root);
  Backend backend(L"");auto start=std::chrono::steady_clock::now();backend.Send(std::string(2*1024*1024,'a'));
  if(std::chrono::steady_clock::now()-start>std::chrono::milliseconds(500))throw std::runtime_error("UI 傳送要求仍會等待管線寫入");
  auto wait=[&](size_t size){auto until=std::chrono::steady_clock::now()+std::chrono::seconds(40);while(std::chrono::steady_clock::now()<until){for(auto& result:backend.Poll()){if(result.size()==size)return;if(result=="{\"backendClosed\":true}")throw std::runtime_error("後端提前中斷");}Sleep(10);}throw std::runtime_error("管線回應逾時");};
  wait(4);backend.Send("large");wait(129*1024*1024);backend.Send("ping");wait(4);
  std::cout<<"非阻塞要求、129 MiB 回應與後續要求測試通過。\n";return 0;
}catch(const std::exception& e){std::cerr<<e.what()<<'\n';return 1;}}
