// Profile-only GitHub device authorization. Credentials are never exposed to IPC.
const deviceUrl = "https://github.com/login/device/code";
const tokenUrl = "https://github.com/login/oauth/access_token";
const userUrl = "https://api.github.com/user";
export const verificationUrl = "https://github.com/login/device";
export function createAccountService({clientId = "", request = fetch, now = Date.now} = {}) {
  const configured = /^[A-Za-z0-9_]{8,100}$/.test(clientId);
  let generation=0, flow=null, profile=null, message="", busy=false;
  async function json(url, params, token) {
    const response = await request(url, {
      ...(params ? {method:"POST",body:new URLSearchParams(params)} : {}),
      headers: { Accept:"application/json", "User-Agent":"Anyway-Desktop-Sign-In", ...(token ? {Authorization:"Bearer "+token}: {}) },
      redirect:"error", signal:AbortSignal.timeout(10000)
    });
    if (!response.ok) throw Error("Provider request failed");
    return response.json();
  }
  const snapshot=()=>({configured,user:profile,code:flow?.userCode??null,message});
  function cancel() { generation++; flow=null; busy=false; message=""; return snapshot(); }
  function logout(){ cancel();profile=null;return snapshot(); }
  async function start(){
    if(!configured||busy||flow||profile)return snapshot();
    const seq=++generation;busy=true;message="Requesting a sign-in code…";
    try {
      const data=await json(deviceUrl,{client_id:clientId,scope:""});
      if(seq!==generation)return snapshot();
      if(data.verification_uri!==verificationUrl||typeof data.device_code!=="string"||data.device_code.length>500||!data.device_code||
        !/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(data.user_code??"")||!Number.isInteger(data.expires_in)||data.expires_in<=0||data.expires_in>1800||
        !Number.isInteger(data.interval)||data.interval<1||data.interval>120)throw Error();
      flow={deviceCode:data.device_code,userCode:data.user_code,expires:now()+data.expires_in*1000,interval:Math.max(data.interval,5)*1000,next:now()+Math.max(data.interval,5)*1000};
      message="Enter the code on GitHub, then return here.";
    } catch { if(seq===generation)message="Could not begin GitHub sign-in. Check the configured app and try again."; }
    finally{if(seq===generation)busy=false;}
    return snapshot();
  }
  async function status(){
    const f=flow;if(!f||busy)return snapshot();
    if(now()>=f.expires){flow=null;message="Code expired. Start again.";return snapshot();}
    if(now()<f.next)return snapshot();
    const seq=generation;busy=true;f.next=now()+f.interval;
    try{
      const data=await json(tokenUrl,{client_id:clientId,device_code:f.deviceCode,grant_type:"urn:ietf:params:oauth:grant-type:device_code"});
      if(seq!==generation)return snapshot();
      if(now()>=f.expires){flow=null;message="Code expired. Start again.";return snapshot();}
      if(data.error==="authorization_pending")return snapshot();
      if(data.error==="slow_down"){f.interval+=5000;f.next=now()+f.interval;return snapshot();}
      if(data.error||typeof data.access_token!=="string"||!data.access_token||data.access_token.length>4096||String(data.token_type).toLowerCase()!=="bearer"||String(data.scope??"").trim())throw Error();
      const u=await json(userUrl,null,data.access_token);
      if(seq!==generation)return snapshot();
      if(!Number.isSafeInteger(u.id)||u.id<=0||!/^[-A-Za-z0-9_]{1,64}$/.test(u.login??""))throw Error();
      profile={id:u.id,login:u.login};flow=null;message="Signed in for this desktop session.";
    }catch{if(seq===generation){flow=null;message="GitHub sign-in was not completed. Start again or continue as guest.";}}
    finally{if(seq===generation)busy=false;}
    return snapshot();
  }
  return {start,status,cancel,logout,snapshot};
}
