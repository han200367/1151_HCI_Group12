const wordSounds = new Map([
    ['雲', new Audio(new URL('../../assets-src/audios/cloud.mp3', import.meta.url).href)],
    ['松', new Audio(new URL('../../assets-src/audios/pine.mp3', import.meta.url).href)],
    ['幽人', new Audio(new URL('../../assets-src/audios/talking_men.mp3', import.meta.url).href)],
    ['奚僮', new Audio(new URL('../../assets-src/audios/sleeping_kid.mp3', import.meta.url).href)],
    ['黑甜鄉', new Audio(new URL('../../assets-src/audios/dream.mp3', import.meta.url).href)],
]);

for (const audio of wordSounds.values()) {
    audio.preload = 'auto';
    audio.volume = 0.72;
    audio.load();
}

const verseSounds = [
    new Audio(new URL('../../assets-src/audios/verse_show_01.mp3', import.meta.url).href),
    new Audio(new URL('../../assets-src/audios/verse_show_02.mp3', import.meta.url).href),
    new Audio(new URL('../../assets-src/audios/verse_show_03.mp3', import.meta.url).href),
    new Audio(new URL('../../assets-src/audios/verse_show_04.mp3', import.meta.url).href),
];
const stampSound = new Audio(
    new URL('../../assets-src/audios/stamp.mp3', import.meta.url).href
);

for (const audio of [...verseSounds, stampSound]) {
    audio.preload = 'auto';
    audio.volume = 0.72;
    audio.load();
}

const backgroundMusic = new Audio(
    new URL('../../assets-src/audios/bg.mp3', import.meta.url).href
);
backgroundMusic.loop = true;
backgroundMusic.volume = 0.3;

let backgroundMusicStarted = false;
let backgroundMusicStartPromise = null;
let backgroundMusicUnlockRequested = false;
let unlockListenersAttached = false;

function removeUnlockListeners() {
    if (!unlockListenersAttached) return;

    document.removeEventListener('pointerdown', unlockAudio);
    document.removeEventListener('touchstart', unlockAudio);
    document.removeEventListener('keydown', unlockAudio);
    unlockListenersAttached = false;
}

function addUnlockListeners() {
    if (unlockListenersAttached) return;

    document.addEventListener('pointerdown', unlockAudio, { once: true });
    document.addEventListener('touchstart', unlockAudio, { once: true });
    document.addEventListener('keydown', unlockAudio, { once: true });
    unlockListenersAttached = true;
}

function startBackgroundMusic() {
    if (backgroundMusicStarted) return Promise.resolve();
    if (backgroundMusicStartPromise) {
        backgroundMusicUnlockRequested = true;
        return backgroundMusicStartPromise;
    }

    backgroundMusicStartPromise = backgroundMusic.play()
        .then(() => {
            backgroundMusicStarted = true;
            removeUnlockListeners();
        })
        .catch((error) => {
            if (error?.name !== 'NotAllowedError') {
                console.warn('Background music unavailable:', error);
                removeUnlockListeners();
                return;
            }
            addUnlockListeners();
        })
        .finally(() => {
            backgroundMusicStartPromise = null;
            if (backgroundMusicUnlockRequested && !backgroundMusicStarted) {
                backgroundMusicUnlockRequested = false;
                void startBackgroundMusic();
            }
        });

    return backgroundMusicStartPromise;
}

export function setupBackgroundMusic() {
    addUnlockListeners();
    void startBackgroundMusic();
}

export function unlockAudio() {
    removeUnlockListeners();
    void startBackgroundMusic();
}

function playCompletionSound(source) {
    const playback = source.cloneNode(true);
    playback.preload = 'auto';
    playback.volume = source.volume;
    playback.currentTime = 0;

    const release = () => {
        playback.removeEventListener('ended', release);
        playback.removeEventListener('error', release);
        playback.pause();
        playback.removeAttribute('src');
        playback.load();
    };
    playback.addEventListener('ended', release, { once: true });
    playback.addEventListener('error', release, { once: true });

    void playback.play().catch(() => {
        release();
    });
}

export function playVerseSound(index) {
    const source = verseSounds[index];
    if (!source) {
        console.warn('Ignoring verse sound with invalid index:', index);
        return;
    }

    playCompletionSound(source);
}

export function playStampSound() {
    playCompletionSound(stampSound);
}

export function playWordSound(word) {
    const source = wordSounds.get(word);
    if (!source) return;

    const playback = source.cloneNode(true);
    playback.preload = 'auto';
    playback.volume = source.volume;
    playback.currentTime = 0;

    const release = () => {
        playback.removeEventListener('ended', release);
        playback.removeEventListener('error', release);
        playback.pause();
        playback.removeAttribute('src');
        playback.load();
    };
    playback.addEventListener('ended', release, { once: true });
    playback.addEventListener('error', release, { once: true });

    void playback.play().catch(() => {
        release();
    });
}
