export async function sendLineNotification(message, isSuccess = true) {
  const token = process.env.LINE_NOTIFY_TOKEN;
  if (!token) return;

  try {
    const body = new URLSearchParams({ message });
    await fetch('https://notify-api.line.me/api/notify', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
  } catch (err) {
    console.error('[line] notification error:', err.message);
  }
}
