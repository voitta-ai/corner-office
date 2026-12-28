// Records one element of this page as an MP4, for a day played back. The labels on the floor are HTML over the canvas, so
// a stream of the canvas would miss them. The browser captures its own tab instead, cropped to the element.

const TYPE = 'video/mp4;codecs=avc1.640033';
const BITS_PER_SECOND = 12e6;
const FRAME_RATE = 30;
// The most that this level of H.264 takes at this shape.
const [MAX_WIDTH, MAX_HEIGHT] = [3840, 2160];
const SETTLE_MS = 700;

// Only browsers built on Chromium can crop a capture to an element, and not all of those can write H.264.
export const canRecord = 'CropTarget' in window && 'MediaRecorder' in window && MediaRecorder.isTypeSupported(TYPE);

// The bar with which the browser says that the tab is shared makes the page smaller. Resolves once the size stays the same.
function settle(node) {
  const retval = new Promise((resolve) => {
    let timer = null;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        observer.disconnect();
        resolve();
      }, SETTLE_MS);
    });
    observer.observe(node);
  });
  return retval;
}

function save(chunks, fileName) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(chunks, { type: 'video/mp4' }));
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

// Copies the capture onto a canvas. Chrome changes the resolution of a capture while it runs, also when the window keeps
// its size, and an MP4 whose resolution changes is broken from there on. A canvas stays as it is.
async function steady(stream, node) {
  const scale = Math.min(devicePixelRatio, MAX_WIDTH / node.clientWidth, MAX_HEIGHT / node.clientHeight);
  // H.264 needs even sides.
  const [width, height] = [node.clientWidth, node.clientHeight].map((side) => Math.floor(side * scale / 2) * 2);
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d', { alpha: false });
  const video = Object.assign(document.createElement('video'), { srcObject: stream, muted: true });
  const copy = () => {
    // In a window of another shape than at the start, the picture gets black edges.
    const fit = Math.min(width / video.videoWidth, height / video.videoHeight);
    const [across, down] = [video.videoWidth * fit, video.videoHeight * fit];
    context.fillRect(0, 0, width, height);
    context.drawImage(video, (width - across) / 2, (height - down) / 2, across, down);
    video.requestVideoFrameCallback(copy);
  };
  video.requestVideoFrameCallback(copy);
  await video.play();
  const retval = canvas.captureStream(FRAME_RATE);
  return retval;
}

// Asks for the tab, and gives back a recorder that has not started yet, with what lets go of the tab if it never will.
// Call it right from a click. Once the recorder stops, also because the sharing was ended, the file is saved and
// onEnd(error) is called.
export async function openRecorder(node, fileName, onEnd) {
  const tab = await navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: 'browser', cursor: 'never', frameRate: FRAME_RATE }, audio: false, preferCurrentTab: true,
  });
  const release = () => tab.getTracks().forEach((track) => track.stop());
  try {
    const [track] = tab.getVideoTracks();
    await track.cropTo(await CropTarget.fromElement(node));
    await settle(node);
    const recorder = new MediaRecorder(await steady(tab, node), { mimeType: TYPE, videoBitsPerSecond: BITS_PER_SECOND });
    const chunks = [];
    let problem = null;
    recorder.addEventListener('dataavailable', ({ data }) => { if (data.size) chunks.push(data); });
    recorder.addEventListener('error', ({ error }) => { problem = error; });
    recorder.addEventListener('stop', () => {
      release();
      if (chunks.length) save(chunks, fileName);
      onEnd(problem);
    });
    track.addEventListener('ended', () => { if (recorder.state !== 'inactive') recorder.stop(); });
    if (track.readyState === 'ended') throw new Error('The sharing was ended before it began.');
    const retval = { recorder, release };
    return retval;
  } catch (error) {
    release();
    throw error;
  }
}
