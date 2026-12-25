import {browserSupportsWebAuthn,startAuthentication,startRegistration} from '@simplewebauthn/browser';

export async function useCredential(optionsJSON:any,create=false){
  if(!window.isSecureContext||!browserSupportsWebAuthn())
    throw new Error('Hãy dùng trình duyệt hỗ trợ Passkey và mở trực tiếp website qua HTTPS.');
  try{
    return create?await startRegistration({optionsJSON}):await startAuthentication({optionsJSON});
  }catch{
    throw new Error('Chưa xác nhận Passkey. Hãy kiểm tra thiết bị và mở website trong tab riêng.');
  }
}
