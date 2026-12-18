import {createHash} from 'node:crypto';

// Bind this short-lived job identity to the exact bytes sent, including the run.
export async function send(data) {
  const body=JSON.stringify(data);
  const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
  url.searchParams.set('audience','taejang-site-v1-'+createHash('sha256').update(body).digest('hex'));
  const identity=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}});
  if(!identity.ok)throw Error('OIDC '+identity.status);
  const {value}=await identity.json();
  const target='https://jgsxpdflgkqroecfjzxq.supabase.co/functions/v1/site-report';
  for(let attempt=0;attempt<3;attempt++){
    const r=await fetch(target,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{'content-type':'application/json','x-workflow-token':value},body}).catch(()=>null);
    if(r?.ok)return r.json();
    if((r && r.status<500)||attempt===2)throw Error('ERP report '+(r?.status||'timeout'));
    await new Promise(resolve=>setTimeout(resolve,2000));
  }
}
