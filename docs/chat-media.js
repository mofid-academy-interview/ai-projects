export const reactionOptions = new Map([
  ['👍', 'پسندیدن'], ['❤️', 'قلب'], ['😂', 'خنده'], ['🎉', 'جشن'], ['😮', 'تعجب'], ['🙏', 'سپاس'],
]);

const emojis = [
  '😀','😃','😄','😁','😆','😅','😂','🤣','🙂','🙃','😉','😊','😇','🥰','😍','🤩','😘','😋','😜',
  '🤔','🫡','🤫','🤗','😎','🥳','😮','😱','🥺','😢','😭','😴','😤','😡','🙈','💙','❤️','🤍',
  '💯','🔥','✨','⭐','🎉','🎈','👍','👎','👏','🙌','🙏','🤝','💪','👋','✌️','👌','✅','🚀','🎯',
];

function button(text, className) {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = className;
  node.textContent = text;
  return node;
}

function audioPlayer(mime, data) {
  const audio = document.createElement('audio');
  audio.controls = true;
  audio.preload = 'none';
  audio.src = 'data:' + mime + ';base64,' + data;
  audio.setAttribute('aria-label', 'پیام صوتی');
  return audio;
}

export function voiceMessage(comment, load) {
  const wrapper = document.createElement('div');
  wrapper.className = 'chat-voice';
  const play = button('▶  پیام صوتی', 'reply-link voice-open');
  wrapper.append(play);
  play.addEventListener('click', async () => {
    play.disabled = true;
    try {
      const voice = comment.voice ?? await load(comment.id);
      const player = audioPlayer(voice.mime, voice.audio);
      wrapper.replaceChildren(player);
      await player.play().catch(() => {});
    } catch {
      play.textContent = 'تلاش دوباره برای پخش ویس';
      play.disabled = false;
    }
  });
  return wrapper;
}

export function mountChatMedia(form) {
  const field = form.querySelector('textarea');
  const bar = document.createElement('div');
  bar.className = 'chat-media-tools';
  form.querySelector('.chat-compose-actions').prepend(bar);

  const picker = document.createElement('details');
  picker.className = 'emoji-picker';
  const title = document.createElement('summary');
  title.textContent = '☺';
  title.setAttribute('aria-label', 'انتخاب ایموجی');
  const grid = document.createElement('div');
  grid.className = 'emoji-grid';
  for (const emoji of emojis) {
    const option = button(emoji, 'emoji-option');
    option.addEventListener('click', () => {
      const start = field.selectionStart, end = field.selectionEnd;
      if (field.value.length - (end - start) + emoji.length > field.maxLength) return;
      field.setRangeText(emoji, start, end, 'end');
      field.dispatchEvent(new Event('input', { bubbles: true }));
      picker.open = false;
      field.focus();
    });
    grid.append(option);
  }
  picker.append(title, grid);
  picker.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      picker.open = false;
      title.focus();
    }
  });
  const record = button('ضبط ویس', 'chat-record');
  const status = document.createElement('span');
  status.className = 'chat-media-status';
  status.setAttribute('role', 'status');
  const preview = document.createElement('div');
  preview.className = 'chat-voice-preview';
  preview.hidden = true;
  bar.append(picker, record, status);
  bar.parentElement.before(preview);

  let voice = null, recorder, stream, timer, generation = 0;
  const stopTracks = () => {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
  };
  function clear() {
    generation += 1;
    clearTimeout(timer);
    if (recorder?.state === 'recording') recorder.stop();
    recorder = null;
    stopTracks();
    voice = null;
    field.required = true;
    preview.hidden = true;
    preview.replaceChildren();
    status.textContent = '';
    record.textContent = 'ضبط ویس';
    record.disabled = false;
    picker.open = false;
  }
  form.addEventListener('reset', clear);
  record.addEventListener('click', async () => {
    if (recorder?.state === 'recording') {
      recorder.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      status.textContent = 'ضبط ویس در این مرورگر در دسترس نیست.';
      return;
    }
    clear();
    const attempt = generation;
    record.disabled = true;
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (attempt !== generation) {
        input.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = input;
      const mime = ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus']
        .find((type) => MediaRecorder.isTypeSupported(type));
      const capture = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32000 });
      recorder = capture;
      const chunks = [];
      capture.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      capture.onerror = () => {
        if (attempt !== generation) return;
        clear();
        status.textContent = 'ضبط ویس انجام نشد.';
      };
      capture.onstop = () => {
        if (attempt !== generation) return;
        clearTimeout(timer);
        stopTracks();
        const type = (capture.mimeType || chunks[0]?.type || '').split(';')[0];
        const clip = new Blob(chunks, { type });
        record.disabled = true;
        if (!clip.size || clip.size > 393216 || !['audio/webm','audio/mp4','audio/ogg'].includes(type)) {
          clear();
          status.textContent = 'ویس آماده نشد. یک ویس کوتاه‌تر ضبط کنید.';
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          if (attempt !== generation) return;
          voice = { mime: type, audio: String(reader.result).split(',')[1] };
          field.required = false;
          preview.hidden = false;
          const remove = button('حذف ویس', 'chat-cancel');
          remove.addEventListener('click', clear);
          preview.replaceChildren(audioPlayer(type, voice.audio), remove);
          status.textContent = '';
          record.textContent = 'ضبط دوباره';
          record.disabled = false;
        };
        reader.onerror = () => {
          if (attempt !== generation) return;
          clear();
          status.textContent = 'آماده‌سازی ویس انجام نشد.';
        };
        reader.readAsDataURL(clip);
      };
      capture.start();
      record.disabled = false;
      record.textContent = 'توقف ضبط';
      status.textContent = 'در حال ضبط…';
      timer = setTimeout(() => { if (capture.state === 'recording') capture.stop(); }, 20000);
    } catch {
      if (attempt !== generation) return;
      clear();
      status.textContent = 'میکروفون در دسترس نیست.';
    }
  });
  return { get voice() { return voice; }, get busy() { return record.disabled || recorder?.state === 'recording'; }, clear };
}
