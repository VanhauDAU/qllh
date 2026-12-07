import { cookies } from "next/headers";
import type { Theme } from "@qllh/domain";
export async function getTheme(): Promise<Theme> {
  const value = (await cookies()).get("theme")?.value;
  return value === "light" || value === "dark" ? value : "system";
}
export const themeScript = `(function(){try{var p=document.cookie.split('; ').find(function(c){return c.startsWith('theme=')});var t=p?p.split('=')[1]:'system';var d=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);document.documentElement.dataset.theme=t;matchMedia('(prefers-color-scheme: dark)').addEventListener('change',function(e){if(document.documentElement.dataset.theme==='system')document.documentElement.classList.toggle('dark',e.matches)})}catch(e){}})();`;
