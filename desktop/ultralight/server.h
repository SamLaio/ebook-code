#pragma once
#include <winsock2.h>
#include <ws2tcpip.h>
#include <filesystem>
#include <fstream>
#include <thread>
#include <string>
#include <algorithm>

// 限制 loopback、唯讀 GET 與 assets 實體目錄，包含解碼後的根路徑與連結檢查。
class LocalServer {
  SOCKET socket_ = INVALID_SOCKET;
  std::thread worker_;
  unsigned short port_ = 0;
  static std::string Decode(std::string path) {
    std::string out;
    for (size_t i=0;i<path.size();i++) {
      if (path[i]=='%' && i+2<path.size()) {
        char* end=nullptr;
        auto pair=path.substr(i+1,2);
        auto value=strtol(pair.c_str(),&end,16);
        if (end && !*end) { out.push_back(static_cast<char>(value));i+=2;continue; }
      }
      out.push_back(path[i]);
    }
    return out;
  }
  static void Send(SOCKET client,const std::string& data) {
    size_t offset=0;
    while(offset<data.size()) {
      int sent=send(client,data.data()+offset,static_cast<int>(std::min<size_t>(data.size()-offset,65536)),0);
      if(sent<=0)break;
      offset+=sent;
    }
  }
  static void Respond(SOCKET client) {
    DWORD timeout=2000;
    setsockopt(client,SOL_SOCKET,SO_RCVTIMEO,reinterpret_cast<char*>(&timeout),sizeof(timeout));
    setsockopt(client,SOL_SOCKET,SO_SNDTIMEO,reinterpret_cast<char*>(&timeout),sizeof(timeout));
    char buffer[8192];
    int size=recv(client,buffer,sizeof(buffer),0);
    if(size<=0)return;
    std::string request(buffer,size);
    auto end=request.find(' ',4);
    std::string path=end==std::string::npos?"":Decode(request.substr(4,end-4));
    auto query=path.find('?');if(query!=std::string::npos)path.resize(query);
    std::replace(path.begin(),path.end(),'\\','/');
    bool allowed=request.rfind("GET ",0)==0 && path.size()>0 && path[0]=='/'
      && path.find("..") == std::string::npos && path.find(':')==std::string::npos && path.find('\0')==std::string::npos;
    if(path=="/")path="/index.html";
    auto missing=[&]{Send(client,"HTTP/1.1 404 Not Found\r\nContent-Length: 9\r\nConnection: close\r\n\r\nNot found");};
    if(!allowed){missing();return;}
    auto encoded=path.substr(1);
    auto relative=std::filesystem::path(std::u8string(reinterpret_cast<const char8_t*>(encoded.data()),encoded.size()));
    if(relative.empty()||relative.has_root_path()){missing();return;}
    for(const auto& part:relative)if(part==".."){missing();return;}
    auto root=std::filesystem::weakly_canonical("assets");
    auto file=std::filesystem::weakly_canonical(root/relative);
    auto inside=file.lexically_relative(root);
    allowed=allowed&&!relative.has_root_path()&&!inside.empty()&&!inside.has_root_path();
    for(const auto& part:inside)if(part=="..")allowed=false;
    allowed=allowed&&std::filesystem::is_regular_file(file);
    std::ifstream stream;
    if(allowed)stream.open(file,std::ios::binary);
    bool found=stream.is_open()&&stream.good();
    std::string body=found?std::string(std::istreambuf_iterator<char>(stream),{}):"Not found";
    auto ext=file.extension().string();
    std::string type="application/octet-stream";
    if(ext==".js"||ext==".mjs")type="application/javascript";
    else if(ext==".css")type="text/css";
    else if(ext==".html")type="text/html; charset=utf-8";
    else if(ext==".xhtml")type="application/xhtml+xml; charset=utf-8";
    else if(ext==".json")type="application/json";
    else if(ext==".svg")type="image/svg+xml";
    else if(ext==".png")type="image/png";
    else if(ext==".jpg"||ext==".jpeg")type="image/jpeg";
    else if(ext==".gif")type="image/gif";
    else if(ext==".woff")type="font/woff";
    else if(ext==".ttf")type="font/ttf";
    else if(ext==".woff2")type="font/woff2";
    Send(client,std::string("HTTP/1.1 ")+(found?"200 OK":"404 Not Found")+"\r\nContent-Type: "+type+
      "\r\nX-Content-Type-Options: nosniff\r\nContent-Length: "+std::to_string(body.size())+"\r\nConnection: close\r\n\r\n"+body);
  }
public:
  LocalServer() {
    WSADATA data; if(WSAStartup(MAKEWORD(2,2),&data)!=0)throw std::runtime_error("無法啟動本機服務");
    socket_=socket(AF_INET,SOCK_STREAM,IPPROTO_TCP);
    sockaddr_in address{};address.sin_family=AF_INET;address.sin_addr.s_addr=htonl(INADDR_LOOPBACK);
    if(bind(socket_,reinterpret_cast<sockaddr*>(&address),sizeof(address))!=0||listen(socket_,16)!=0)
      throw std::runtime_error("無法繫結 loopback 服務");
    int length=sizeof(address);getsockname(socket_,reinterpret_cast<sockaddr*>(&address),&length);
    port_=ntohs(address.sin_port);
    auto listener=socket_;
    worker_=std::thread([listener]{while(true){auto client=accept(listener,nullptr,nullptr);if(client==INVALID_SOCKET)break;try{Respond(client);}catch(...){}closesocket(client);}});
  }
  unsigned short port()const{return port_;}
  ~LocalServer(){closesocket(socket_);if(worker_.joinable())worker_.join();WSACleanup();}
};
