#include <windows.h>
#include <mfapi.h>
#include <mfvirtualcamera.h>
#include <algorithm>
#include <string>
#include <iostream>

#pragma comment(lib, "mfplat.lib")
#pragma comment(lib, "mfuuid.lib")
#pragma comment(lib, "advapi32.lib")

static std::wstring getArgument(int argc, wchar_t** argv, const wchar_t* name) {
    for (int index = 1; index < argc - 1; ++index) {
        if (_wcsicmp(argv[index], name) == 0) return argv[index + 1];
    }
    return L"";
}

static HRESULT registerSource(const std::wstring& sourceDll, const std::wstring& clsid) {
    const std::wstring classKey = L"Software\\Classes\\CLSID\\" + clsid;
    const std::wstring serverKey = classKey + L"\\InprocServer32";
    HKEY key = nullptr;
    HRESULT hr = HRESULT_FROM_WIN32(RegCreateKeyExW(HKEY_CURRENT_USER, classKey.c_str(), 0, nullptr,
        0, KEY_WRITE, nullptr, &key, nullptr));
    if (FAILED(hr)) return hr;
    const wchar_t description[] = L"MediaGuy Virtual Camera Source";
    RegSetValueExW(key, nullptr, 0, REG_SZ, reinterpret_cast<const BYTE*>(description),
        static_cast<DWORD>((wcslen(description) + 1) * sizeof(wchar_t)));
    RegCloseKey(key);

    hr = HRESULT_FROM_WIN32(RegCreateKeyExW(HKEY_CURRENT_USER, serverKey.c_str(), 0, nullptr,
        0, KEY_WRITE, nullptr, &key, nullptr));
    if (FAILED(hr)) return hr;
    RegSetValueExW(key, nullptr, 0, REG_EXPAND_SZ, reinterpret_cast<const BYTE*>(sourceDll.c_str()),
        static_cast<DWORD>((sourceDll.size() + 1) * sizeof(wchar_t)));
    const wchar_t threadingModel[] = L"Both";
    RegSetValueExW(key, L"ThreadingModel", 0, REG_SZ, reinterpret_cast<const BYTE*>(threadingModel),
        static_cast<DWORD>((wcslen(threadingModel) + 1) * sizeof(wchar_t)));
    RegCloseKey(key);
    return S_OK;
}

int wmain(int argc, wchar_t** argv) {
    const std::wstring sourceDll = getArgument(argc, argv, L"--source-dll");
    const std::wstring sourceClsid = getArgument(argc, argv, L"--source-clsid");
    const bool stayAlive = std::find_if(argv + 1, argv + argc, [](wchar_t* arg) {
        return _wcsicmp(arg, L"--stay") == 0;
    }) != argv + argc;
    if (sourceDll.empty() || sourceClsid.empty()) {
        std::wcerr << L"Missing --source-dll or --source-clsid" << std::endl;
        return 2;
    }

    HRESULT hr = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    if (FAILED(hr)) return 3;
    hr = MFStartup(MF_VERSION, MFSTARTUP_FULL);
    if (FAILED(hr)) {
        CoUninitialize();
        return 4;
    }
    hr = registerSource(sourceDll, sourceClsid);
    if (FAILED(hr)) {
        MFShutdown();
        CoUninitialize();
        return 5;
    }

    IMFVirtualCamera* virtualCamera = nullptr;
    hr = MFCreateVirtualCamera(
        MFVirtualCameraType_SoftwareCameraSource,
        MFVirtualCameraLifetime_Session,
        MFVirtualCameraAccess_CurrentUser,
        L"MediaGuy Display",
        sourceClsid.c_str(),
        nullptr,
        0,
        &virtualCamera);
    if (FAILED(hr) || !virtualCamera) {
        MFShutdown();
        CoUninitialize();
        return 6;
    }

    hr = virtualCamera->Start(nullptr);
    if (FAILED(hr)) {
        std::wcerr << L"Virtual camera start failed: 0x" << std::hex << static_cast<unsigned long>(hr) << std::endl;
        virtualCamera->Release();
        MFShutdown();
        CoUninitialize();
        return 7;
    }

    std::wcout << L"READY" << std::endl;
    if (stayAlive) {
        while (true) Sleep(1000);
    } else {
        std::wstring command;
        while (std::wcin >> command) {
            if (command == L"stop") break;
        }
    }

    virtualCamera->Stop();
    virtualCamera->Shutdown();
    virtualCamera->Release();
    MFShutdown();
    CoUninitialize();
    return 0;
}
