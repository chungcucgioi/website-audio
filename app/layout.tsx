import type { Metadata } from 'next';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import '@fontsource-variable/lora';
import './globals.css';
import './realm.css';
import './nightfall.css';
import './studio.css';
import './membership.css';
import './community.css';
import './users.css';
import './discovery.css';
export const metadata: Metadata = {title:'Chung Cực Giới',description:'Không gian nghe truyện dành riêng cho bạn. Lắng nghe, thư giãn và tiếp tục câu chuyện theo nhịp riêng.',icons:{icon:'/favicon.svg?v=11'}};
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="vi" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:"try{var p=localStorage.getItem('ccg-palette');if(['ocean','amber','rose'].includes(p))document.documentElement.dataset.palette=p;var t=localStorage.getItem('nghe-theme');if(t!=='dark'&&t!=='light')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t}catch(e){}"}}/></head><body>{children}</body></html>}
