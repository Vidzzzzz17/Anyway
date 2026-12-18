import { useEffect, useState } from "react";
import { api, type AccountState } from "../bridge";
export function AccountSettings(){
 const [account,setAccount]=useState<AccountState|null>(null);
 const [working,setWorking]=useState(false);
 useEffect(()=>{
   let active=true;
   const refresh=()=>void api.account.status().then(s=>{if(active)setAccount(s)}).catch(()=>{});
   refresh();const timer=setInterval(refresh,1500);
   return ()=>{active=false;clearInterval(timer)};
 },[]);
 async function change(action: "start"|"cancel"|"logout"|"open"){
   setWorking(true);
   try{if(action==="open")await api.account.open();
     else setAccount(await api.account[action]());
   }catch{setAccount(s=>s?{...s,message:"Account operation failed. Continue as guest or retry."}:s)}finally{setWorking(false)}
 }
 return <div className="settings-group">
  <div className="settings-group-title">Account</div>
  <div className="settings-card">
   <div className="settings-row"><div><div className="settings-row-title">{account?.user ? "GitHub: "+account.user.login : "Local guest"}</div>
    <div className="settings-row-note">Optional profile only. No repository access or workspace sync. Your local files and AI remain available without sign-in.</div>
   </div>{account?.user?<button className="ghost-button" disabled={working} onClick={()=>void change("logout")}>Sign out</button>:account?.configured&&!account.code?<button className="ghost-button" disabled={working} onClick={()=>void change("start")}>Sign in with GitHub</button>:null}</div>
   {account?.code?<div className="settings-row is-stacked"><div className="settings-row-title">Enter this code on GitHub: <strong>{account.code}</strong></div><div className="settings-inline"><button className="ghost-button" disabled={working} onClick={()=>void change("open")}>Open GitHub verification</button><button className="ghost-button" disabled={working} onClick={()=>void change("cancel")}>Cancel</button></div></div>:null}
   {account?.message?<div className="settings-row-note" role="status">{account.message}</div>:null}
   {account&&!account.configured?<div className="settings-row-note">Desktop OAuth requires a configured public client ID. Guest mode is ready. Browser Google and GitHub sign-in have separate configuration.</div>:null}
  </div>
 </div>;
}
