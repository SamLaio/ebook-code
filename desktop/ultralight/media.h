#pragma once
#include "native.h"
#include <mfapi.h>
#include <mfmediaengine.h>
#include <wrl/client.h>
#include <atomic>
#include <cmath>
#include <algorithm>
using Microsoft::WRL::ComPtr;

class MediaNotify:public IMFMediaEngineNotify{
  std::atomic<ULONG> refs_{1};
public:
  std::atomic<DWORD> error{0},loaded{0};
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id,void** out)override{
    if(!out)return E_POINTER;*out=nullptr;if(id==__uuidof(IUnknown)||id==__uuidof(IMFMediaEngineNotify)){*out=static_cast<IMFMediaEngineNotify*>(this);AddRef();return S_OK;}return E_NOINTERFACE;
  }
  ULONG STDMETHODCALLTYPE AddRef()override{return ++refs_;}
  ULONG STDMETHODCALLTYPE Release()override{auto n=--refs_;if(!n)delete this;return n;}
  HRESULT STDMETHODCALLTYPE EventNotify(DWORD event,DWORD_PTR p1,DWORD)override{
    if(event==MF_MEDIA_ENGINE_EVENT_ERROR)error=static_cast<DWORD>(p1);
    if(event==MF_MEDIA_ENGINE_EVENT_LOADEDMETADATA)loaded=1;
    return S_OK;
  }
};
class MediaWindow{
  HWND window_=nullptr,video_=nullptr,status_=nullptr;
  ComPtr<IMFMediaEngine> engine_;ComPtr<MediaNotify> callback_;
  static LRESULT CALLBACK Proc(HWND hwnd,UINT msg,WPARAM w,LPARAM l){
    auto* self=reinterpret_cast<MediaWindow*>(GetWindowLongPtrW(hwnd,GWLP_USERDATA));
    if(msg==WM_NCCREATE){self=static_cast<MediaWindow*>(reinterpret_cast<CREATESTRUCTW*>(l)->lpCreateParams);SetWindowLongPtrW(hwnd,GWLP_USERDATA,reinterpret_cast<LONG_PTR>(self));}
    if(self&&self->engine_){
      try{
        if(msg==WM_COMMAND){
          switch(LOWORD(w)){case 1:self->Control("play",0);break;case 2:self->Control("pause",0);break;case 3:self->Control("seek",0);break;
            case 4:self->Control("seek",self->engine_->GetCurrentTime()-10);break;case 5:self->Control("seek",self->engine_->GetCurrentTime()+10);break;}
          return 0;
        }
        if(msg==WM_CLOSE){self->engine_->Pause();ShowWindow(hwnd,SW_HIDE);return 0;}
        if(msg==WM_TIMER){
          auto position=self->engine_->GetCurrentTime(),duration=self->engine_->GetDuration();
          std::wstring label=self->callback_->error?L"無法播放此格式；請確認 Windows 媒體功能與檔案內容。":self->engine_->IsEnded()?L"播放完畢":self->engine_->IsPaused()?L"已暫停":L"播放中";
          label+=L"  "+std::to_wstring(static_cast<int>(std::isfinite(position)?position:0))+L" / "+std::to_wstring(static_cast<int>(std::isfinite(duration)?duration:0))+L" 秒";
          SetWindowTextW(self->status_,label.c_str());return 0;
        }
        if(msg==WM_SIZE){RECT rect;GetClientRect(hwnd,&rect);MoveWindow(self->video_,0,0,rect.right,std::max(1L,rect.bottom-85),TRUE);
          for(int i=0;i<5;i++)MoveWindow(GetDlgItem(hwnd,i+1),10+i*125,rect.bottom-75,120,32,TRUE);
          MoveWindow(self->status_,10,rect.bottom-35,rect.right-20,30,TRUE);ComPtr<IMFMediaEngineEx> ex;
          if(SUCCEEDED(self->engine_.As(&ex))){RECT dst{0,0,rect.right,std::max(1L,rect.bottom-85)};ex->UpdateVideoStream(nullptr,&dst,nullptr);}return 0;}
      }catch(const std::exception& e){MessageBoxW(hwnd,Wide(e.what()).c_str(),L"影音預覽",MB_OK|MB_ICONERROR);return 0;}
    }
    return DefWindowProcW(hwnd,msg,w,l);
  }
public:
  bool Open(HWND,const std::string& source){
    auto path=std::filesystem::weakly_canonical(std::filesystem::path(std::u8string(reinterpret_cast<const char8_t*>(source.data()),source.size())));
    auto inside=[&path](std::filesystem::path root){auto relative=path.lexically_relative(std::filesystem::weakly_canonical(root));auto text=relative.generic_string();return !relative.empty()&&!relative.is_absolute()&&text!=".."&&text.rfind("../",0)!=0;};
    if(!(inside(PortableRoot()/L"work")||inside(std::filesystem::current_path()/L"assets/media-tests"))||!std::filesystem::is_regular_file(path))throw std::runtime_error("影音來源必須是工作目錄內的本機檔案");
    if(!engine_){
      if(window_)DestroyWindow(window_);
      WNDCLASSW cls{};cls.lpfnWndProc=Proc;cls.hInstance=GetModuleHandleW(nullptr);cls.lpszClassName=L"EbookCodeNativeMedia";cls.hCursor=LoadCursorW(nullptr,IDC_ARROW);cls.hbrBackground=reinterpret_cast<HBRUSH>(COLOR_WINDOW+1);RegisterClassW(&cls);
      window_=CreateWindowW(cls.lpszClassName,L"EPUB 原生影音預覽",WS_OVERLAPPEDWINDOW,150,150,720,500,nullptr,nullptr,cls.hInstance,this);
      if(!window_)throw std::runtime_error("無法建立影音預覽視窗");
      video_=CreateWindowW(L"STATIC",L"",WS_CHILD|WS_VISIBLE|SS_BLACKRECT,0,0,700,380,window_,nullptr,cls.hInstance,nullptr);
      const wchar_t* labels[]={L"播放",L"暫停",L"回到開頭",L"倒退 10 秒",L"前進 10 秒"};
      for(int i=0;i<5;i++)CreateWindowW(L"BUTTON",labels[i],WS_CHILD|WS_VISIBLE|BS_PUSHBUTTON,10+i*125,385,120,32,window_,reinterpret_cast<HMENU>(static_cast<INT_PTR>(i+1)),cls.hInstance,nullptr);
      status_=CreateWindowW(L"STATIC",L"準備中",WS_CHILD|WS_VISIBLE,10,425,680,30,window_,nullptr,cls.hInstance,nullptr);
      callback_.Attach(new MediaNotify());ComPtr<IMFAttributes> attrs;Check(MFCreateAttributes(&attrs,3),"無法準備影音屬性");
      Check(attrs->SetUnknown(MF_MEDIA_ENGINE_CALLBACK,callback_.Get()),"無法準備影音事件");
      Check(attrs->SetUINT64(MF_MEDIA_ENGINE_PLAYBACK_HWND,reinterpret_cast<UINT64>(video_)),"無法連接影音畫面");
      ComPtr<IMFMediaEngineClassFactory> factory;Check(CoCreateInstance(CLSID_MFMediaEngineClassFactory,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&factory)),"無法載入 Windows Media Foundation；此 Windows 可能缺少媒體功能");
      Check(factory->CreateInstance(0,attrs.Get(),&engine_),"無法建立 Windows 影音引擎");
      SetTimer(window_,1,500,nullptr);
    }
    callback_->error=0;callback_->loaded=0;engine_->Pause();
    BSTR url=SysAllocString(path.c_str());if(!url)throw std::runtime_error("影音路徑記憶體不足");auto hr=engine_->SetSource(url);SysFreeString(url);Check(hr,"無法開啟影音");
    engine_->SetAutoPlay(TRUE);Check(engine_->Play(),"無法開始播放");ShowWindow(window_,SW_SHOW);ShowWindow(window_,SW_RESTORE);SetForegroundWindow(window_);return true;
  }
  bool Control(const std::string& action,double value){
    if(!engine_)throw std::runtime_error("尚未開啟影音");
    if(action=="play")Check(engine_->Play(),"無法播放");
    else if(action=="pause")Check(engine_->Pause(),"無法暫停");
    else if(action=="seek"){auto duration=engine_->GetDuration();Check(engine_->SetCurrentTime(std::clamp(value,0.0,std::isfinite(duration)?duration:0.0)),"無法跳轉");}
    else if(action=="volume")Check(engine_->SetVolume(std::clamp(value,0.0,1.0)),"無法設定音量");
    else if(action=="close"){engine_->Pause();ShowWindow(window_,SW_HIDE);}
    else throw std::runtime_error("無效的影音操作");return true;
  }
  std::string State(){
    if(!engine_)return "{\"loaded\":false}";
    auto current=engine_->GetCurrentTime(),duration=engine_->GetDuration();DWORD width=0,height=0;engine_->GetNativeVideoSize(&width,&height);
    return "{\"loaded\":"+std::string(callback_->loaded?"true":"false")+",\"error\":"+std::to_string(callback_->error)+",\"paused\":"+(engine_->IsPaused()?"true":"false")+",\"position\":"+std::to_string(std::isfinite(current)?current:0)+",\"duration\":"+std::to_string(std::isfinite(duration)?duration:0)+",\"width\":"+std::to_string(width)+",\"height\":"+std::to_string(height)+"}";
  }
  ~MediaWindow(){if(engine_){engine_->Shutdown();engine_.Reset();}if(window_)DestroyWindow(window_);}
};
