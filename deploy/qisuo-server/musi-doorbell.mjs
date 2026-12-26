// 邮件只传事件类型和房间 ID，正文通过桥接 inbox 拉取。
export function createMusiDoorbell({apiKey,from,to,fetchImpl=fetch}={}) {
  if (!apiKey && !from && !to) return;
  if (!apiKey || !from || !to) {
    console.warn('[慕斯门铃] 发信配置不完整，门铃未启用');
    return;
  }

  return async ({type,room_id}) => {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: '[栖所门铃] 有新事件',
        text: `event=${type} room_id=${room_id}`,
      }),
      signal: AbortSignal.timeout(5000),
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error('邮件服务拒绝投递请求');
  };
}
