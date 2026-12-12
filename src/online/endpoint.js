export function roomSocketUrl(pageHref, configured='') {
  const page=new URL(pageHref);
  if(!configured && page.hostname.endsWith('.vercel.app')){
    throw new Error('This Vercel build needs a multiplayer server. Set VITE_MULTIPLAYER_URL to the public game server.');
  }
  const url=new URL(configured || '/online',page);
  if(url.protocol==='https:')url.protocol='wss:';
  else if(url.protocol==='http:')url.protocol='ws:';
  if(!['ws:','wss:'].includes(url.protocol) || url.username || url.password || url.hash)
    throw new Error('The multiplayer server URL is invalid.');
  if(page.protocol==='https:' && url.protocol!=='wss:')throw new Error('This site needs a secure wss multiplayer URL.');
  if(url.pathname==='/')url.pathname='/online';
  return url;
}
