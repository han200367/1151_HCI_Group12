let audioContext = null;
let masterGain = null;
let enabled = false;
let muted = false;

function getAudioContext() {
    if (!audioContext) {
        const AudioContextClass =
            window.AudioContext || window.webkitAudioContext;

        audioContext = new AudioContextClass();
        masterGain = audioContext.createGain();
        masterGain.gain.value = 0.85;
        masterGain.connect(audioContext.destination);
    }

    return audioContext;
}

export function setupAudioButton(button) {
    if (!button) return;

    button.addEventListener('click', async () => {
        try {
            getAudioContext();
            await audioContext.resume();

            if (!enabled) {
                enabled = true;
                muted = false;
            } else {
                muted = !muted;
            }

            button.textContent = muted ? '音效：關閉' : '音效：開啟';
        } catch (error) {
            console.warn('Audio unavailable:', error);
            button.textContent = '音效無法啟動';
        }
    });
}

function makeEnvelope(gain, start, duration, peak = 0.5) {
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.08);
    gain.gain.exponentialRampToValueAtTime(
        0.0001,
        start + duration
    );
}

function playTone(
    frequency,
    duration,
    volume = 0.3,
    type = 'sine',
    delay = 0
) {
    const ctx = getAudioContext();
    const start = ctx.currentTime + delay;

    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);

    makeEnvelope(gain, start, duration, volume);

    oscillator.connect(gain);
    gain.connect(masterGain);

    oscillator.start(start);
    oscillator.stop(start + duration + 0.05);
}

function playNoise(
    duration,
    volume = 0.25,
    filterType = 'lowpass',
    frequency = 1000,
    delay = 0
) {
    const ctx = getAudioContext();
    const start = ctx.currentTime + delay;

    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
    }

    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    source.buffer = buffer;

    filter.type = filterType;
    filter.frequency.value = frequency;
    filter.Q.value = 0.7;

    makeEnvelope(gain, start, duration, volume);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);

    source.start(start);
    source.stop(start + duration);
}

// 雲：綿長的風聲與空氣流動
function playCloud() {
    playNoise(3.2, 0.48, 'lowpass', 650);
    playNoise(2.5, 0.18, 'bandpass', 1100, 0.35);
    playTone(220, 2.8, 0.12, 'sine');
}

// 松：松針摩擦與樹枝風聲
function playPine() {
    playNoise(2.3, 0.42, 'highpass', 1700);
    playNoise(2.8, 0.3, 'bandpass', 900, 0.25);
    playTone(146.83, 1.8, 0.12, 'triangle');
}

// 幽人：古琴般的低沉撥弦
function playHermit() {
    playTone(196, 1.8, 0.42, 'triangle');
    playTone(293.66, 1.5, 0.2, 'sine', 0.22);
    playTone(392, 1.8, 0.16, 'triangle', 0.48);
}

// 夜閣：清脆、帶泛音的鐘聲
function playPavilion() {
    playTone(523.25, 2.4, 0.36, 'sine');
    playTone(659.25, 2.1, 0.22, 'sine', 0.04);
    playTone(1046.5, 1.8, 0.13, 'sine', 0.08);
    playTone(783.99, 2.2, 0.16, 'sine', 0.35);
}

// 奚僮：兩段清楚的腳步聲
function playAttendant() {
    // 第一步：低沉腳步
    playNoise(0.32, 0.85, 'lowpass', 250);

    // 腳步的木質敲擊感
    playTone(85, 0.3, 0.48, 'triangle', 0.03);
    playTone(145, 0.18, 0.32, 'triangle', 0.08);

    // 第二步：稍微延遲的腳步
    playNoise(0.32, 0.85, 'lowpass', 250, 0.48);
    playTone(95, 0.3, 0.48, 'triangle', 0.51);
    playTone(155, 0.18, 0.32, 'triangle', 0.56);
}

// 假寐：緩慢的呼吸聲
function playSleep() {
    // 吸氣
    playNoise(1.4, 0.8, 'bandpass', 850);

    // 吐氣
    playNoise(1.8, 0.85, 'lowpass', 600, 1.45);

    // 低沉、平穩的呼吸底音
    playTone(110, 3.4, 0.2, 'sine');
}

// 黑甜鄉：夢境般的上行旋律
function playDream() {
    playTone(523.25, 1.5, 0.28, 'sine');
    playTone(659.25, 1.5, 0.3, 'sine', 0.28);
    playTone(783.99, 1.7, 0.32, 'sine', 0.56);
    playTone(1046.5, 2.5, 0.36, 'sine', 0.84);
    playTone(1318.51, 2.2, 0.2, 'sine', 1.15);
}

export function playWordSound(word) {
    if (!enabled || muted) return;

    getAudioContext();

    switch (word) {
        case '雲':
            playCloud();
            break;
        case '松':
            playPine();
            break;
        case '幽人':
            playHermit();
            break;
        case '夜閣':
            playPavilion();
            break;
        case '奚僮':
            playAttendant();
            break;
        case '假寐':
            playSleep();
            break;
        case '黑甜鄉':
            playDream();
            break;
    }
}
