#include <d3d11.h>
#include <cstdio>
#include <wrl/client.h>
using Microsoft::WRL::ComPtr;
int main() {
    ComPtr<ID3D11Device> device;
    D3D_FEATURE_LEVEL level;
    HRESULT hr = D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr,
        D3D11_CREATE_DEVICE_BGRA_SUPPORT,nullptr,0,D3D11_SDK_VERSION,&device,&level,nullptr);
    if (FAILED(hr)) {
        printf("D3D11 hardware unavailable (0x%08lx)\n", (unsigned long)hr);
        return 1;
    }
    ComPtr<IDXGIDevice> dx;
    ComPtr<IDXGIAdapter> adapter;
    DXGI_ADAPTER_DESC desc{};
    if (FAILED(device.As(&dx)) || FAILED(dx->GetAdapter(&adapter)) ||
        FAILED(adapter->GetDesc(&desc))) return 2;
    wprintf(L"D3D11 hardware: %ls, feature level %x\n",desc.Description,level);
    return 0;
}
