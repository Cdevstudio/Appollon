const STORAGE_KEY = 'metronome-settings';

const settings = {
    bpm: 100,
    beatsPerMeasure: 4,
    subdivision: 1,
    sound: 'wood',
    volume: 80,
    accents: [3, 1, 1, 1],
    steps: [],
    playSteps: false,
    repeatSteps: false,
    vibrate: false
};

let measuresPerStep = 4;
let audioContext = null;
let noiseBuffer = null;
let isPlaying = false;
let isFinished = false;
let nextNoteTime = 0;
let currentBeat = 0;
let currentSubBeat = 0;
let currentMeasure = 0;
let currentStep = 0;
let currentStepMeasure = 0;
let schedulerTimer = null;
let endTimer = null;
let eventQueue = [];
let wakeLock = null;
let tapTimes = [];
let speechLatency = 0.2;
let voiceQueue = [];

const speechAvailable = 'speechSynthesis' in window;

const orb = document.getElementById('orb');
const bpmDisplay = document.getElementById('bpmDisplay');
const tempoName = document.getElementById('tempoName');
const beatsContainer = document.getElementById('beats');
const statusText = document.getElementById('status');
const bpmSlider = document.getElementById('bpmSlider');
const playButton = document.getElementById('playButton');
const tapButton = document.getElementById('tapButton');
const beatsCount = document.getElementById('beatsCount');
const volumeSlider = document.getElementById('volumeSlider');
const vibrationRow = document.getElementById('vibrationRow');
const vibrationCheckbox = document.getElementById('vibrationCheckbox');
const measuresCount = document.getElementById('measuresCount');
const stepsList = document.getElementById('stepsList');
const addStepButton = document.getElementById('addStepButton');
const clearStepsButton = document.getElementById('clearStepsButton');
const playStepsCheckbox = document.getElementById('playStepsCheckbox');
const repeatStepsCheckbox = document.getElementById('repeatStepsCheckbox');


function loadSettings() {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
        Object.assign(settings, saved);
    } catch (error) {
        console.log('Impossible de lire les réglages sauvegardés');
    }
}

function saveSettings() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (error) {
        console.log('Impossible de sauvegarder les réglages');
    }
}

function clamp(value, min, max) {
    if (value < min) {
        return min;
    }
    if (value > max) {
        return max;
    }
    return value;
}

function getTempoName(bpm) {
    if (bpm < 60) return 'Largo';
    if (bpm < 66) return 'Larghetto';
    if (bpm < 76) return 'Adagio';
    if (bpm < 108) return 'Andante';
    if (bpm < 120) return 'Moderato';
    if (bpm < 156) return 'Allegro';
    if (bpm < 176) return 'Vivace';
    if (bpm < 200) return 'Presto';
    return 'Prestissimo';
}


function showTab(name) {
    document.querySelectorAll('.tab').forEach(function (tab) {
        tab.setAttribute('aria-selected', tab.dataset.tab === name);
    });

    document.querySelectorAll('.panel').forEach(function (panel) {
        panel.hidden = panel.dataset.tab !== name;
    });

    document.querySelector('.panels').scrollTop = 0;
}

function detectDevice() {
    const userAgent = navigator.userAgent;
    const hasTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
    const shortSide = Math.min(screen.width, screen.height);

    const isIpad = /iPad|Tablet/i.test(userAgent) || (/Macintosh/.test(userAgent) && navigator.maxTouchPoints > 1);
    const isAndroidTablet = /Android/i.test(userAgent) && !/Mobile/i.test(userAgent);
    const isPhoneAgent = /iPhone|iPod|Android.*Mobile|Mobi/i.test(userAgent);

    let device = 'desktop';

    if (isIpad || isAndroidTablet) {
        device = 'tablet';
    } else if (isPhoneAgent) {
        device = 'phone';
    } else if (hasTouch && shortSide < 600) {
        device = 'phone';
    } else if (hasTouch && shortSide >= 600 && /Android|Linux arm/i.test(userAgent)) {
        device = 'tablet';
    }

    document.body.dataset.device = device;
    vibrationRow.hidden = !(device !== 'desktop' && 'vibrate' in navigator);
}


function resizeAccents() {
    const accents = [];

    for (let i = 0; i < settings.beatsPerMeasure; i++) {
        if (settings.accents[i] !== undefined) {
            accents.push(settings.accents[i]);
        } else if (i === 0) {
            accents.push(3);
        } else {
            accents.push(1);
        }
    }

    settings.accents = accents;

    if (currentBeat >= settings.beatsPerMeasure) {
        currentBeat = 0;
    }
}

function renderBeats() {
    const barHeights = [8, 34, 66, 100];
    const levelNames = ['muet', 'faible', 'moyen', 'fort'];

    beatsContainer.innerHTML = '';

    settings.accents.forEach(function (level, index) {
        const button = document.createElement('button');
        button.className = 'beat';
        button.dataset.index = index;
        button.setAttribute('aria-label', 'Temps ' + (index + 1) + ' : ' + levelNames[level]);

        const bar = document.createElement('span');
        bar.className = 'bar';
        bar.style.height = barHeights[level] + '%';
        button.appendChild(bar);

        button.addEventListener('click', function () {
            if (settings.accents[index] === 0) {
                settings.accents[index] = 3;
            } else {
                settings.accents[index] = settings.accents[index] - 1;
            }
            renderBeats();
            saveSettings();
        });

        beatsContainer.appendChild(button);
    });
}

function renderSteps() {
    stepsList.innerHTML = '';
    stepsList.hidden = settings.steps.length === 0;

    settings.steps.forEach(function (step, index) {
        const item = document.createElement('li');

        if (isPlaying && settings.playSteps && index === currentStep) {
            item.className = 'current';
        }

        const label = document.createElement('span');
        let measureWord = 'mesure';
        if (step.measures > 1) {
            measureWord = 'mesures';
        }
        label.textContent = step.measures + ' ' + measureWord + ' à ' + step.bpm + ' bpm, ' + step.beats + ' temps';
        item.appendChild(label);

        const removeButton = document.createElement('button');
        removeButton.textContent = '×';
        removeButton.setAttribute('aria-label', 'Supprimer l’étape ' + (index + 1));
        removeButton.addEventListener('click', function () {
            settings.steps.splice(index, 1);
            renderSteps();
            saveSettings();
        });
        item.appendChild(removeButton);

        stepsList.appendChild(item);
    });
}

function updateInterface() {
    bpmDisplay.textContent = settings.bpm;
    bpmSlider.value = settings.bpm;
    tempoName.textContent = getTempoName(settings.bpm);
    beatsCount.textContent = settings.beatsPerMeasure;
    measuresCount.textContent = measuresPerStep;
    volumeSlider.value = settings.volume;
    playStepsCheckbox.checked = settings.playSteps;
    repeatStepsCheckbox.checked = settings.repeatSteps;
    vibrationCheckbox.checked = settings.vibrate;

    document.querySelectorAll('[data-subdivision]').forEach(function (chip) {
        chip.setAttribute('aria-pressed', Number(chip.dataset.subdivision) === settings.subdivision);
    });

    document.querySelectorAll('[data-sound]').forEach(function (chip) {
        chip.setAttribute('aria-pressed', chip.dataset.sound === settings.sound);
    });

    if (isPlaying) {
        playButton.textContent = 'Arrêter';
    } else {
        playButton.textContent = 'Démarrer';
    }

    playButton.setAttribute('aria-pressed', isPlaying);
    orb.setAttribute('aria-pressed', isPlaying);

    saveSettings();
}

function setBpm(value) {
    settings.bpm = clamp(Math.round(value), 20, 300);
    updateInterface();
}

function setBeatsPerMeasure(value) {
    settings.beatsPerMeasure = clamp(value, 1, 16);
    resizeAccents();
    renderBeats();
    updateInterface();
}


function pickFrenchVoice() {
    const voices = window.speechSynthesis.getVoices();

    const frenchVoices = voices.filter(function (voice) {
        return voice.lang && voice.lang.toLowerCase().startsWith('fr');
    });

    const localVoice = frenchVoices.find(function (voice) {
        return voice.localService;
    });

    return localVoice || frenchVoices[0] || null;
}

function getSpeechRate() {
    return clamp(settings.bpm / 65, 1, 2.5);
}

function speak(number) {
    if (!speechAvailable) {
        return;
    }

    const synth = window.speechSynthesis;

    if (synth.speaking || synth.pending) {
        synth.cancel();
    }

    const utterance = new SpeechSynthesisUtterance(String(number));
    utterance.lang = 'fr-FR';
    utterance.volume = settings.volume / 100;
    utterance.rate = getSpeechRate();

    const voice = pickFrenchVoice();
    if (voice) {
        utterance.voice = voice;
    }

    const callTime = audioContext ? audioContext.currentTime : 0;

    utterance.onstart = function () {
        if (!audioContext || !isPlaying) {
            return;
        }
        const measured = audioContext.currentTime - callTime;
        speechLatency = clamp(speechLatency * 0.6 + measured * 0.4, 0.03, 0.6);
    };

    synth.speak(utterance);
}

function initAudio() {
    if (!audioContext) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        audioContext = new AudioContextClass();

        noiseBuffer = audioContext.createBuffer(1, audioContext.sampleRate, audioContext.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
            data[i] = Math.random() * 2 - 1;
        }
    }

    if (audioContext.state === 'suspended') {
        audioContext.resume();
    }
}

function playSound(time, level, isSubBeat) {
    if (level === 0 || settings.sound === 'voice') {
        return;
    }

    let volume = settings.volume / 100;
    let pitch;

    if (isSubBeat) {
        volume = volume * 0.3;
        pitch = 0.85;
    } else {
        volume = volume * [0, 0.4, 0.7, 1][level];
        pitch = [0, 1, 1.25, 1.6][level];
    }

    const gain = audioContext.createGain();
    gain.connect(audioContext.destination);

    function setEnvelope(startVolume, duration) {
        gain.gain.setValueAtTime(Math.max(startVolume, 0.001), time);
        gain.gain.exponentialRampToValueAtTime(0.0005, time + duration);
    }

    function addOscillator(type, frequency, duration, endFrequency) {
        const oscillator = audioContext.createOscillator();
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(frequency, time);

        if (endFrequency) {
            oscillator.frequency.exponentialRampToValueAtTime(endFrequency, time + duration);
        }

        oscillator.connect(gain);
        oscillator.start(time);
        oscillator.stop(time + duration + 0.03);
    }

    function addNoise(filterType, frequency, duration) {
        const source = audioContext.createBufferSource();
        source.buffer = noiseBuffer;

        const filter = audioContext.createBiquadFilter();
        filter.type = filterType;
        filter.frequency.value = frequency;

        source.connect(filter);
        filter.connect(gain);
        source.start(time, Math.random() * 0.5);
        source.stop(time + duration + 0.02);
    }

    switch (settings.sound) {
        case 'wood':
            setEnvelope(volume, 0.07);
            addOscillator('triangle', 880 * pitch, 0.07);
            addOscillator('sine', 1760 * pitch, 0.04);
            break;

        case 'beep':
            setEnvelope(volume * 0.8, 0.09);
            addOscillator('sine', 880 * pitch, 0.09);
            break;

        case 'click':
            setEnvelope(volume * 0.5, 0.02);
            addOscillator('square', 1800 * pitch, 0.02);
            break;

        case 'cowbell':
            setEnvelope(volume * 0.35, 0.28);
            addOscillator('square', 560 * pitch, 0.28);
            addOscillator('square', 845 * pitch, 0.28);
            break;

        case 'kick':
            setEnvelope(volume * 1.2, 0.2);
            addOscillator('sine', 150 * pitch, 0.18, 45);
            break;

        case 'hihat':
            setEnvelope(volume, 0.06);
            addNoise('highpass', 6000 * pitch, 0.06);
            break;

        case 'snare':
            setEnvelope(volume, 0.16);
            addNoise('bandpass', 1800 * pitch, 0.15);
            addOscillator('triangle', 200 * pitch, 0.1, 120);
            break;

        case 'clap':
            gain.gain.setValueAtTime(volume, time);
            const burstTimes = [0.012, 0.024, 0.036];
            for (let i = 0; i < burstTimes.length; i++) {
                gain.gain.setValueAtTime(0.05 * volume, time + burstTimes[i]);
                gain.gain.setValueAtTime(volume, time + burstTimes[i] + 0.008);
            }
            gain.gain.exponentialRampToValueAtTime(0.0005, time + 0.14);
            addNoise('bandpass', 1300 * pitch, 0.14);
            break;

        case 'tom':
            setEnvelope(volume, 0.25);
            addOscillator('sine', 220 * pitch, 0.22, 90);
            break;

        case 'marimba':
            setEnvelope(volume, 0.28);
            addOscillator('sine', 523 * pitch, 0.28);
            addOscillator('sine', 2092 * pitch, 0.05);
            break;

        case 'claves':
            setEnvelope(volume * 0.9, 0.05);
            addOscillator('sine', 2500 * pitch, 0.05);
            break;

        case 'drop':
            setEnvelope(volume * 0.8, 0.1);
            addOscillator('sine', 1400 * pitch, 0.1, 500);
            break;

        case 'synth':
            setEnvelope(volume * 0.3, 0.14);
            addOscillator('sawtooth', 330 * pitch, 0.14);
            break;

        case 'triangle':
            setEnvelope(volume * 0.4, 0.7);
            addOscillator('sine', 3000 * pitch, 0.7);
            addOscillator('sine', 4500 * pitch, 0.5);
            break;
    }
}


function scheduleNotes() {
    while (!isFinished && nextNoteTime < audioContext.currentTime + 0.12) {
        const isSubBeat = currentSubBeat > 0;
        let level = 1;

        if (!isSubBeat) {
            level = settings.accents[currentBeat];
        }

        playSound(nextNoteTime, level, isSubBeat);

        eventQueue.push({
            time: nextNoteTime,
            beat: currentBeat,
            subBeat: currentSubBeat,
            measure: currentMeasure,
            step: currentStep,
            stepMeasure: currentStepMeasure,
            level: level
        });

        if (!isSubBeat && settings.sound === 'voice' && level > 0) {
            voiceQueue.push({
                time: nextNoteTime,
                number: currentBeat + 1
            });
        }

        advanceNote();
    }
}

function advanceNote() {
    nextNoteTime += 60 / settings.bpm / settings.subdivision;
    currentSubBeat++;

    if (currentSubBeat < settings.subdivision) {
        return;
    }

    currentSubBeat = 0;
    currentBeat++;

    if (currentBeat < settings.beatsPerMeasure) {
        return;
    }

    currentBeat = 0;
    currentMeasure++;
    onMeasureEnd();
}

function onMeasureEnd() {
    if (!settings.playSteps || settings.steps.length === 0) {
        return;
    }

    currentStepMeasure++;

    if (currentStepMeasure < settings.steps[currentStep].measures) {
        return;
    }

    currentStepMeasure = 0;
    currentStep++;

    if (currentStep < settings.steps.length) {
        applyStep(currentStep);
    } else if (settings.repeatSteps) {
        currentStep = 0;
        applyStep(0);
    } else {
        finishPlayback();
    }
}

function applyStep(index) {
    const step = settings.steps[index];

    settings.bpm = step.bpm;
    settings.beatsPerMeasure = step.beats;
    settings.accents = step.accents.slice();

    renderBeats();
    updateInterface();
    renderSteps();
}

function finishPlayback() {
    isFinished = true;
    clearInterval(schedulerTimer);

    const delay = Math.max(0, (nextNoteTime - audioContext.currentTime) * 1000);
    endTimer = setTimeout(function () {
        stopPlayback(true);
    }, delay);
}


function animationLoop() {
    if (!isPlaying) {
        return;
    }

    const now = audioContext.currentTime;

    while (eventQueue.length > 0 && eventQueue[0].time <= now) {
        showEvent(eventQueue.shift());
    }

    while (voiceQueue.length > 0 && voiceQueue[0].time - speechLatency <= now) {
        const word = voiceQueue.shift();
        if (word.time + 0.3 > now) {
            speak(word.number);
        }
    }

    requestAnimationFrame(animationLoop);
}

function showEvent(event) {
    if (event.subBeat > 0) {
        return;
    }

    document.querySelectorAll('.beat').forEach(function (button) {
        button.classList.toggle('on', Number(button.dataset.index) === event.beat);
    });

    if (settings.vibrate && !vibrationRow.hidden && navigator.vibrate && event.level > 0) {
        if (event.level === 3) {
            navigator.vibrate(35);
        } else {
            navigator.vibrate(15);
        }
    }

    let message = 'Mesure ' + (event.measure + 1);

    if (settings.playSteps && settings.steps.length > 0 && settings.steps[event.step]) {
        message = 'Étape ' + (event.step + 1) + ' sur ' + settings.steps.length +
            ', mesure ' + (event.stepMeasure + 1) + ' sur ' + settings.steps[event.step].measures;
    }

    statusText.textContent = message;

    if (event.beat === 0) {
        renderSteps();
    }
}


async function requestWakeLock() {
    try {
        if (navigator.wakeLock) {
            wakeLock = await navigator.wakeLock.request('screen');
        }
    } catch (error) {
        console.log('Écran de veille : verrouillage impossible');
    }
}

function startPlayback() {
    initAudio();

    if (settings.sound === 'voice' && speechAvailable) {
        const primer = new SpeechSynthesisUtterance(' ');
        primer.volume = 0;
        window.speechSynthesis.speak(primer);
    }

    isPlaying = true;
    isFinished = false;
    currentBeat = 0;
    currentSubBeat = 0;
    currentMeasure = 0;
    currentStep = 0;
    currentStepMeasure = 0;
    eventQueue = [];
    voiceQueue = [];

    if (settings.playSteps && settings.steps.length > 0) {
        applyStep(0);
    }

    nextNoteTime = audioContext.currentTime + 0.08;
    schedulerTimer = setInterval(scheduleNotes, 25);
    scheduleNotes();

    updateInterface();
    animationLoop();
    requestWakeLock();
}

function stopPlayback(finishedNaturally) {
    isPlaying = false;
    clearInterval(schedulerTimer);
    clearTimeout(endTimer);
    eventQueue = [];
    voiceQueue = [];
    currentBeat = 0;
    currentSubBeat = 0;
    currentMeasure = 0;

    if (speechAvailable) {
        window.speechSynthesis.cancel();
    }

    if (wakeLock) {
        wakeLock.release();
        wakeLock = null;
    }

    document.querySelectorAll('.beat').forEach(function (button) {
        button.classList.remove('on');
    });

    if (finishedNaturally === true) {
        statusText.textContent = 'Terminé';
    } else {
        statusText.textContent = 'Prêt';
    }

    renderSteps();
    updateInterface();
}

function togglePlayback() {
    if (isPlaying) {
        stopPlayback();
    } else {
        startPlayback();
    }
}

function tapTempo() {
    const now = performance.now();

    if (tapTimes.length > 0 && now - tapTimes[tapTimes.length - 1] > 2000) {
        tapTimes = [];
    }

    tapTimes.push(now);
    tapTimes = tapTimes.slice(-6);

    if (tapTimes.length > 1) {
        const totalTime = tapTimes[tapTimes.length - 1] - tapTimes[0];
        const averageInterval = totalTime / (tapTimes.length - 1);
        setBpm(60000 / averageInterval);
    }
}


document.querySelectorAll('.tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
        showTab(tab.dataset.tab);
    });
});

document.querySelectorAll('[data-action]').forEach(function (button) {
    button.addEventListener('click', function () {
        const delta = Number(button.dataset.delta);
        const action = button.dataset.action;

        if (action === 'bpm') {
            setBpm(settings.bpm + delta);
        } else if (action === 'beats') {
            setBeatsPerMeasure(settings.beatsPerMeasure + delta);
        } else if (action === 'measures') {
            measuresPerStep = clamp(measuresPerStep + delta, 1, 999);
            updateInterface();
        }
    });
});

document.querySelectorAll('[data-subdivision]').forEach(function (chip) {
    chip.addEventListener('click', function () {
        settings.subdivision = Number(chip.dataset.subdivision);
        updateInterface();
    });
});

document.querySelectorAll('[data-sound]').forEach(function (chip) {
    chip.addEventListener('click', function () {
        settings.sound = chip.dataset.sound;
        updateInterface();

        if (settings.sound === 'voice') {
            if (speechAvailable) {
                speak(1);
            } else {
                statusText.textContent = 'Synthèse vocale indisponible sur ce navigateur';
            }
        } else {
            initAudio();
            playSound(audioContext.currentTime + 0.02, 3, false);
        }
    });
});

orb.addEventListener('click', togglePlayback);
playButton.addEventListener('click', togglePlayback);
tapButton.addEventListener('click', tapTempo);

bpmSlider.addEventListener('input', function () {
    setBpm(Number(bpmSlider.value));
});

volumeSlider.addEventListener('input', function () {
    settings.volume = Number(volumeSlider.value);
    saveSettings();
});

playStepsCheckbox.addEventListener('change', function () {
    settings.playSteps = playStepsCheckbox.checked;
    saveSettings();
});

repeatStepsCheckbox.addEventListener('change', function () {
    settings.repeatSteps = repeatStepsCheckbox.checked;
    saveSettings();
});

vibrationCheckbox.addEventListener('change', function () {
    settings.vibrate = vibrationCheckbox.checked;
    saveSettings();
});

addStepButton.addEventListener('click', function () {
    settings.steps.push({
        measures: measuresPerStep,
        bpm: settings.bpm,
        beats: settings.beatsPerMeasure,
        accents: settings.accents.slice()
    });
    settings.playSteps = true;
    renderSteps();
    updateInterface();
});

clearStepsButton.addEventListener('click', function () {
    settings.steps = [];
    settings.playSteps = false;
    renderSteps();
    updateInterface();
});

document.addEventListener('keydown', function (event) {
    if (document.body.dataset.device !== 'desktop') {
        return;
    }

    const onButton = event.target.tagName === 'BUTTON';
    const onSlider = event.target.type === 'range';
    const step = event.shiftKey ? 5 : 1;

    if (event.code === 'Space' && !onButton) {
        event.preventDefault();
        togglePlayback();
    } else if (event.key === 'ArrowUp' && !onSlider) {
        event.preventDefault();
        setBpm(settings.bpm + step);
    } else if (event.key === 'ArrowDown' && !onSlider) {
        event.preventDefault();
        setBpm(settings.bpm - step);
    } else if (event.key === 't' || event.key === 'T') {
        tapTempo();
    }
});

document.addEventListener('visibilitychange', function () {
    if (isPlaying && document.visibilityState === 'visible') {
        requestWakeLock();
    }
});

window.addEventListener('resize', detectDevice);
window.addEventListener('orientationchange', detectDevice);


loadSettings();
settings.bpm = clamp(settings.bpm, 20, 300);
settings.beatsPerMeasure = clamp(settings.beatsPerMeasure, 1, 16);
resizeAccents();

if (speechAvailable) {
    window.speechSynthesis.getVoices();
}

detectDevice();
showTab('tempo');
renderBeats();
renderSteps();
updateInterface();
