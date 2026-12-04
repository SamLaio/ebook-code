#include "server.h"
#include "native.h"
#include "media.h"
#include <AppCore/App.h>
#include <AppCore/Window.h>
#include <Ultralight/JS.h>
#include <Ultralight/Listener.h>
#include <commctrl.h>
#include <shellapi.h>
using namespace ultralight;

class EditorApp:public WindowListener,public ViewListener,public LoadListener,public AppListener{
  LocalServer server_;Backend backend_;MediaWindow media_;
  RefPtr<App> app_;RefPtr<Window> window_;RefPtr<Panel> panel_;js::API api_{"nativeHost"};
  std::string origin_;bool ready_=false,resize_pending_=false;
  HWND Hwnd(){return static_cast<HWND>(window_->native_handle());}
  static LRESULT CALLBACK Subclass(HWND hwnd,UINT msg,WPARAM w,LPARAM l,UINT_PTR,DWORD_PTR ref){
    auto* self=reinterpret_cast<EditorApp*>(ref);
    // AppCore 不轉送 Windows 系統按鍵；只補上本程式的 Alt+/，避免攔截 AltGr。
    if(msg==WM_SYSKEYDOWN&&(w==VK_OEM_2||w==VK_DIVIDE)&&(GetKeyState(VK_MENU)&0x8000)&&!(GetKeyState(VK_CONTROL)&0x8000)){
      if(self->ready_&&!(l&(1LL<<30)))self->panel_->view()->EvaluateScript("window.dispatchEvent(new Event('ebookcode-complete-alt'))");
      return 0;
    }
    if(msg==WM_SYSCHAR&&w=='/'&&(GetKeyState(VK_MENU)&0x8000)&&!(GetKeyState(VK_CONTROL)&0x8000))return 0;
    if(msg==WM_CLOSE){self->RequestClose();return 0;}
    if(msg==WM_DROPFILES){
      auto drop=reinterpret_cast<HDROP>(w);std::string paths="[";UINT count=DragQueryFileW(drop,0xFFFFFFFF,nullptr,0);
      for(UINT i=0;i<count;i++){UINT n=DragQueryFileW(drop,i,nullptr,0);std::wstring path(n+1,L'\0');DragQueryFileW(drop,i,path.data(),n+1);path.resize(n);if(i)paths+=',';paths+=Quote(Utf8(path));}
      DragFinish(drop);self->panel_->view()->EvaluateScript(("window.__compatDrop?.("+paths+"])").c_str());return 0;
    }
    return DefSubclassProc(hwnd,msg,w,l);
  }
public:
  void RequestClose(){if(!ready_)app_->Quit();else panel_->view()->EvaluateScript("if(!window.__compatEmit?.('tauri://close-requested',{}))nativeHost.windowAction('destroy')");}
  EditorApp(const std::wstring& book,const std::string& page):backend_(book){
    Settings settings;settings.developer_name="EbookCode";settings.app_name="EbookCodeUltralight";
    app_=App::Create(settings);app_->set_listener(this);
    window_=Window::Create(app_->main_monitor(),1200,850,false,WindowFlags::CustomChrome|WindowFlags::Resizable|WindowFlags::Maximizable|WindowFlags::Hidden);
    window_->SetTitle("Ebook Code v" EBOOKCODE_VERSION " — Ultralight");window_->set_listener(this);
    for(auto size:{ICON_SMALL,ICON_BIG}){
      int metric=size==ICON_SMALL?SM_CXSMICON:SM_CXICON;
      auto icon=LoadImageW(GetModuleHandleW(nullptr),MAKEINTRESOURCEW(1),IMAGE_ICON,GetSystemMetrics(metric),GetSystemMetrics(metric+1),LR_SHARED);
      if(!icon)throw std::runtime_error("無法載入程式圖示");
      SendMessageW(Hwnd(),WM_SETICON,size,reinterpret_cast<LPARAM>(icon));
    }
    panel_=window_->AddPanel();panel_->view()->set_view_listener(this);panel_->view()->set_load_listener(this);
    origin_="http://127.0.0.1:"+std::to_string(server_.port());
    api_.Bind("request",[this](std::string value){backend_.Send(value);});
    api_.Bind("record",[](std::string value){std::ofstream("results.jsonl",std::ios::app)<<value<<'\n';});
    api_.Bind("clipboardWrite",[this](std::string text,std::string html){return WriteClipboard(Hwnd(),text,html);});
    api_.Bind("clipboardRead",[this](){return ReadClipboard(Hwnd());});
    api_.Bind("preferencesRead",[](){return ReadPreferences();});
    api_.Bind("preferencesWrite",[](std::string value){return WritePreferences(value);});
    api_.Bind("dialog",[this](std::string kind,std::string path,bool multiple){return FileDialog(Hwnd(),kind,path,multiple);});
    api_.Bind("message",[this](std::string text,bool question){return MessageBoxW(Hwnd(),Wide(text).c_str(),L"Ebook Code",question?MB_YESNO|MB_ICONQUESTION:MB_OK|MB_ICONINFORMATION)==IDYES;});
    api_.Bind("windowAction",[this](std::string action){
      if(action=="destroy"){app_->Quit();return true;}if(action=="minimize")ShowWindow(Hwnd(),SW_MINIMIZE);
      else if(action=="close")PostMessageW(Hwnd(),WM_CLOSE,0,0);
      else if(action=="maximize")ShowWindow(Hwnd(),SW_MAXIMIZE);else if(action=="unmaximize")ShowWindow(Hwnd(),SW_RESTORE);
      else if(action=="toggle_maximize")ShowWindow(Hwnd(),IsZoomed(Hwnd())?SW_RESTORE:SW_MAXIMIZE);
      else if(action=="start_dragging")return window_->BeginDragMove();
      else if(action=="is_maximized")return IsZoomed(Hwnd())!=FALSE;
      else if(action=="show")ShowWindow(Hwnd(),SW_SHOW);else if(action=="set_focus")SetForegroundWindow(Hwnd());return false;
    });
    api_.Bind("mediaOpen",[this](std::string path)->js::Result<bool>{try{return media_.Open(Hwnd(),path);}catch(const std::exception& e){std::ofstream("console.log",std::ios::app)<<"MEDIA_ERROR "<<e.what()<<'\n';return js::Unexpected(js::Error::Make(js::ErrorType::Error,e.what()));}});
    api_.Bind("mediaControl",[this](std::string action,double value){return media_.Control(action,value);});
    api_.Bind("mediaState",[this](){return media_.State();});
    api_["root"]=Utf8(std::filesystem::current_path().wstring());
    api_["version"]=std::string(EBOOKCODE_VERSION);
    api_["workRoot"]=Utf8((PortableRoot()/L"work").wstring());
    if(!api_.AttachTo(panel_->view().get(),{.origin_rules={origin_.c_str()}}))throw std::runtime_error("無法建立原生橋接");
    SetWindowSubclass(Hwnd(),Subclass,1,reinterpret_cast<DWORD_PTR>(this));DragAcceptFiles(Hwnd(),TRUE);
    panel_->view()->LoadURL((origin_+"/"+page).c_str());window_->ShowWhenReady();
  }
  void OnClose(Window*)override{app_->Quit();}
  void OnResize(Window*,double,double)override{resize_pending_=true;}
  void OnWindowStateChanged(Window*,WindowState)override{resize_pending_=true;}
  void OnUpdate()override{
    if(!ready_)return;
    if(resize_pending_){resize_pending_=false;panel_->view()->EvaluateScript("window.__compatEmit?.('tauri://resize',{width:innerWidth,height:innerHeight})");}
    for(auto& response:backend_.Poll())panel_->view()->EvaluateScript(("window.__compatResolve?.("+response+")").c_str());
  }
  void OnDOMReady(View*,uint64_t,bool main,const String&)override{if(main)ready_=true;}
  void OnAddConsoleMessage(View*,const ConsoleMessage& m)override{
    std::ofstream log("console.log",std::ios::app);log<<static_cast<int>(m.level())<<" "<<m.source_id().utf8().data()<<":"<<m.line_number()<<" "<<m.message().utf8().data();
    for(uint32_t i=1;i<m.num_arguments();i++){JSStringRef value=JSValueToStringCopy(m.argument_context(),m.argument_at(i),nullptr);if(value){size_t n=JSStringGetMaximumUTF8CStringSize(value);std::string text(n,'\0');n=JSStringGetUTF8CString(value,text.data(),n);if(n)log<<" | "<<text.substr(0,n-1);JSStringRelease(value);}}
    log<<'\n';
  }
  void OnFailLoading(View*,uint64_t,bool,const String& url,const String& description,const String&,int code)override{
    std::ofstream("console.log",std::ios::app)<<"LOAD_FAILED "<<code<<" "<<url.utf8().data()<<" "<<description.utf8().data()<<'\n';
  }
  void Run(){app_->Run();}
};
int wmain(int argc,wchar_t** argv){
  try{
    wchar_t path[32768];if(!GetModuleFileNameW(nullptr,path,32768))return 1;
    auto initial=std::filesystem::current_path();auto root=std::filesystem::path(path).parent_path();std::filesystem::current_path(root);
    auto settings=PortableRoot()/L"EbookCodeData";std::filesystem::create_directories(settings);SetEnvironmentVariableW(L"APPDATA",settings.c_str());
    Check(CoInitializeEx(nullptr,COINIT_APARTMENTTHREADED),"無法初始化 Windows COM");Check(MFStartup(MF_VERSION),"無法初始化 Windows 媒體功能");
    {std::wstring book;std::string page=std::filesystem::exists(root/L"EbookCodeData/run-compatibility-tests")?"compatibility.html":"index.html";for(int i=1;i<argc;i++){if(std::wstring(argv[i])==L"--test")page="compatibility.html";else book=(initial/std::filesystem::path(argv[i])).lexically_normal().wstring();}
      EditorApp app(book,page);app.Run();}
    MFShutdown();CoUninitialize();return 0;
  }catch(const std::exception& e){MessageBoxW(nullptr,Wide(e.what()).c_str(),L"Ebook Code啟動失敗",MB_OK|MB_ICONERROR);return 1;}
}
