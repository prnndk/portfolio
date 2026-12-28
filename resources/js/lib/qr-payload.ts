export type WifiSecurity = 'WPA' | 'WEP' | 'nopass';

/** Wi-Fi join string read by phone cameras. `\ ; , : "` are separators in this format, so they are escaped. */
export function wifiPayload(ssid: string, password: string, security: WifiSecurity, hidden: boolean): string {
    const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');

    return `WIFI:T:${security};S:${esc(ssid)};${security === 'nopass' ? '' : `P:${esc(password)};`}${hidden ? 'H:true;' : ''};`;
}
