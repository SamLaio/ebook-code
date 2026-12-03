// 以 UTF-16 JNI 字串傳遞檔案路徑，避免 java.exe 的 ANSI 引數轉換。
#include <windows.h>
#include <jni.h>
#include <filesystem>
#include <cstdio>
#include <stdexcept>

int wmain(int argc, wchar_t** argv) {
  if (argc < 2) return 2;
  try {
    wchar_t module[32768];
    auto length = GetModuleFileNameW(nullptr, module, 32768);
    if (!length || length == 32768) return 2;
    auto tools = std::filesystem::path(module).parent_path();
    auto bin = tools.parent_path() / L"java/bin";
    SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_DEFAULT_DIRS | LOAD_LIBRARY_SEARCH_USER_DIRS);
    AddDllDirectory(bin.c_str());
    auto library = LoadLibraryExW((bin / L"server/jvm.dll").c_str(), nullptr,
                                 LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_DEFAULT_DIRS);
    if (!library) return 2;
    auto create = reinterpret_cast<jint(JNICALL*)(JavaVM**, void**, void*)>(GetProcAddress(library, "JNI_CreateJavaVM"));
    if (!create) return 2;
    JavaVMOption options[] = {{const_cast<char*>("-Xmx512m"), nullptr},
                             {const_cast<char*>("-Dfile.encoding=UTF-8"), nullptr},
                             {const_cast<char*>("-Djava.class.path=/__ebookcode_no_system_classes__"), nullptr}};
    JavaVMInitArgs init{JNI_VERSION_1_8, 3, options, JNI_FALSE};
    JavaVM* vm = nullptr;
    JNIEnv* env = nullptr;
    if (create(&vm, reinterpret_cast<void**>(&env), &init) != JNI_OK) return 2;
    auto checked = [&] {
      if (env->ExceptionCheck()) {
        env->ExceptionDescribe();
        throw std::runtime_error("JNI 呼叫失敗");
      }
    };
    auto string = [&](const wchar_t* value) {
      auto result = env->NewString(reinterpret_cast<const jchar*>(value), static_cast<jsize>(wcslen(value)));
      checked();
      return result;
    };
    auto fileClass = env->FindClass("java/io/File"); checked();
    auto file = env->NewObject(fileClass, env->GetMethodID(fileClass, "<init>", "(Ljava/lang/String;)V"),
                               string((tools / L"epubcheck.jar").c_str())); checked();
    auto uri = env->CallObjectMethod(file, env->GetMethodID(fileClass, "toURI", "()Ljava/net/URI;")); checked();
    auto uriClass = env->FindClass("java/net/URI"); checked();
    auto url = env->CallObjectMethod(uri, env->GetMethodID(uriClass, "toURL", "()Ljava/net/URL;")); checked();
    auto urlClass = env->FindClass("java/net/URL"); checked();
    auto urls = env->NewObjectArray(1, urlClass, url); checked();
    auto loaderClass = env->FindClass("java/net/URLClassLoader"); checked();
    auto loader = env->CallStaticObjectMethod(loaderClass, env->GetStaticMethodID(loaderClass, "newInstance", "([Ljava/net/URL;Ljava/lang/ClassLoader;)Ljava/net/URLClassLoader;"), urls, nullptr); checked();
    auto threadClass = env->FindClass("java/lang/Thread"); checked();
    auto thread = env->CallStaticObjectMethod(threadClass, env->GetStaticMethodID(threadClass, "currentThread", "()Ljava/lang/Thread;")); checked();
    env->CallVoidMethod(thread, env->GetMethodID(threadClass, "setContextClassLoader", "(Ljava/lang/ClassLoader;)V"), loader); checked();
    auto checker = static_cast<jclass>(env->CallObjectMethod(loader, env->GetMethodID(loaderClass, "loadClass", "(Ljava/lang/String;)Ljava/lang/Class;"), string(L"com.adobe.epubcheck.tool.Checker"))); checked();
    auto main = env->GetStaticMethodID(checker, "main", "([Ljava/lang/String;)V"); checked();
    auto strings = env->FindClass("java/lang/String"); checked();
    auto args = env->NewObjectArray(argc - 1, strings, nullptr); checked();
    for (int i = 1; i < argc; ++i) {
      auto value = string(argv[i]);
      env->SetObjectArrayElement(args, i - 1, value);
      env->DeleteLocalRef(value); checked();
    }
    env->CallStaticVoidMethod(checker, main, args); checked();
    vm->DestroyJavaVM();
    return 0;
  } catch (const std::exception& error) {
    std::fprintf(stderr, "%s\n", error.what());
    return 2;
  }
}
