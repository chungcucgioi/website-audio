// Optional scheduled Worker. Only send the secret to the configured staging origin.
export default {
  async scheduled(_event,env){
    const base=new URL(env.CCG_STAGING_ORIGIN);
    if(base.protocol!=='https:'||!env.CCG_CRON_SECRET)throw new Error('Missing staging configuration');
    const result=await fetch(new URL('/api/payments/reconcile',base.origin),{
      method:'POST',redirect:'manual',headers:{'X-Secret-Key':env.CCG_CRON_SECRET}
    });
    if(!result.ok)throw new Error('Reconciliation unavailable');
    const summary=await result.json();
    if(summary.failed||typeof summary.checked!=='number')throw new Error('Check pending sandbox orders');
  }
};
