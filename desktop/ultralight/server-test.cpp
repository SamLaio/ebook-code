#include "server.h"
#include <windows.h>
#include <iostream>

std::string Get(unsigned short port,const std::string& path){
  auto client=socket(AF_INET,SOCK_STREAM,IPPROTO_TCP);sockaddr_in address{};address.sin_family=AF_INET;address.sin_port=htons(port);address.sin_addr.s_addr=htonl(INADDR_LOOPBACK);
  if(connect(client,reinterpret_cast<sockaddr*>(&address),sizeof(address)))throw std::runtime_error("測試連線失敗");
  auto request="GET "+path+" HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n";
  send(client,request.data(),static_cast<int>(request.size()),0);
  char bytes[8192];int n;std::string response;while((n=recv(client,bytes,sizeof(bytes),0))>0)response.append(bytes,n);closesocket(client);return response;
}
int main(){try{
  auto base=std::filesystem::absolute("server-test-"+std::to_string(GetCurrentProcessId()));
  std::filesystem::create_directories(base/"assets");
  std::ofstream(base/"assets/index.html")<<"inside-marker";std::ofstream(base/"outside.html")<<"outside-marker";
  std::filesystem::current_path(base);LocalServer server;
  auto expect=[&](const std::string& path,bool allowed){auto result=Get(server.port(),path);if((result.find("200 OK")!=std::string::npos)!=allowed||result.find("outside-marker")!=std::string::npos)throw std::runtime_error("路徑隔離失敗："+path);};
  expect("/",true);expect("/index.html?ok=1",true);
  expect("/../outside.html",false);expect("/%2e%2e/outside.html",false);expect("/%5coutside.html",false);
  auto absolute=(base/"outside.html").generic_string();expect("/"+absolute.substr(2),false);
  expect("//"+absolute.substr(3),false);expect("/C:/Windows/win.ini",false);
  std::cout<<"主介面 HTTP 服務正常路徑與根路徑／編碼跳脫測試通過。\n";return 0;
}catch(const std::exception& e){std::cerr<<e.what()<<'\n';return 1;}}
