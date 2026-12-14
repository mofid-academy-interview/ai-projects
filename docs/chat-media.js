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

const icons = {
  mic: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Zm7 8v2a7 7 0 0 1-14 0v-2m7 9v3m-3 0h6',
  stop: 'M6 6h12v12H6z',
  clip: 'M21 11.5l-8.5 8.5a5 5 0 0 1-7-7l9-9a3 3 0 0 1 4.2 4.2l-9 9a1 1 0 0 1-1.4-1.4l8-8',
};
const maxAttachmentBytes = 5 * 1024 * 1024;
const fileTypes = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  pdf: 'application/pdf', txt: 'text/plain', zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

function setIcon(control, icon, label) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', icons[icon]);
  svg.append(path);
  control.setAttribute('aria-label', label);
  control.title = label;
  control.replaceChildren(svg);
}

export function attachmentMessage(comment, load) {
  const wrapper = document.createElement('div');
  wrapper.className = 'chat-attachment';
  const open = button(comment.attachment_name, 'reply-link attachment-open');
  open.title = 'باز کردن پیوست';
  wrapper.append(open);
  open.addEventListener('click', async () => {
    open.disabled = true;
    try {
      const file = comment.attachment ?? await load(comment.id);
      const download = document.createElement('a');
      download.className = 'reply-link attachment-download';
      download.textContent = 'دانلود فایل';
      download.download = comment.attachment_name;
      download.href = 'data:application/octet-stream;base64,' + file.payload;
      if (['image/png','image/jpeg','image/webp','image/gif'].includes(file.mime)) {
        const image = document.createElement('img');
        image.alt = comment.attachment_name;
        image.src = 'data:' + file.mime + ';base64,' + file.payload;
        wrapper.replaceChildren(image, download);
      } else {
        open.after(download);
        download.click();
        open.remove();
      }
    } catch {
      open.disabled = false;
      open.textContent = 'تلاش دوباره برای باز کردن پیوست';
    }
  });
  return wrapper;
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
  const record = button('', 'chat-record chat-icon');
  setIcon(record, 'mic', 'ضبط ویس');
  const attach = button('', 'chat-attach chat-icon');
  setIcon(attach, 'clip', 'پیوست عکس یا فایل');
  const files = document.createElement('input');
  files.type = 'file';
  files.hidden = true;
  files.accept = Object.keys(fileTypes).map((extension) => '.' + extension).join(',');
  attach.addEventListener('click', () => files.click());
  const status = document.createElement('span');
  status.className = 'chat-media-status';
  status.setAttribute('role', 'status');
  const preview = document.createElement('div');
  preview.className = 'chat-voice-preview';
  preview.hidden = true;
  bar.append(picker, attach, record, files, status);
  bar.parentElement.before(preview);

  let voice = null, attachment = null, recorder, stream, timer, generation = 0;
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
    attachment = null;
    files.value = '';
    attach.disabled = false;
    field.required = true;
    preview.hidden = true;
    preview.replaceChildren();
    status.textContent = '';
    setIcon(record, 'mic', 'ضبط ویس');
    record.disabled = false;
    picker.open = false;
  }
  form.addEventListener('reset', clear);
  files.addEventListener('change', () => {
    const file = files.files[0];
    if (!file) return;
    clear();
    const mime = fileTypes[file.name.split('.').pop()?.toLowerCase()];
    if (!mime || !file.size || file.size > maxAttachmentBytes) {
      status.textContent = 'فایل پشتیبانی‌شده تا ۵ مگابایت انتخاب کنید.';
      return;
    }
    const attempt = generation;
    attach.disabled = true;
    const reader = new FileReader();
    reader.onload = () => {
      if (attempt !== generation) return;
      attachment = { name: file.name.slice(0, 150), mime, payload: String(reader.result).split(',')[1] };
      field.required = false;
      preview.hidden = false;
      const remove = button('حذف پیوست', 'chat-cancel');
      remove.addEventListener('click', clear);
      preview.replaceChildren(document.createTextNode(attachment.name), remove);
      attach.disabled = false;
    };
    reader.onerror = () => {
      if (attempt !== generation) return;
      clear();
      status.textContent = 'خواندن فایل انجام نشد.';
    };
    reader.readAsDataURL(file);
  });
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
          setIcon(record, 'mic', 'ضبط دوباره');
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
      setIcon(record, 'stop', 'توقف ضبط');
      status.textContent = 'در حال ضبط…';
      timer = setTimeout(() => { if (capture.state === 'recording') capture.stop(); }, 20000);
    } catch {
      if (attempt !== generation) return;
      clear();
      status.textContent = 'میکروفون در دسترس نیست.';
    }
  });
  return { get voice() { return voice; }, get attachment() { return attachment; }, get busy() { return attach.disabled || record.disabled || recorder?.state === 'recording'; }, clear };
}
