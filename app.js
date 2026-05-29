// State Management
let alarms = JSON.parse(localStorage.getItem('alarms')) || [];
let activeTab = 'alarm';
let selectedDays = []; // 0=Sun, 1=Mon, etc.
let editingAlarmId = null;

// Audio Context for Alarm Synth
let audioCtx = null;
let alarmSoundInterval = null;
let isRinging = false;
let currentRingingAlarm = null;

// Stopwatch State
let swInterval = null;
let swStartTime = 0;
let swElapsedTime = 0;
let swLaps = [];

// Timer State
let timerInterval = null;
let timerDuration = 0; // seconds
let timerTimeLeft = 0; // seconds
let isTimerPaused = false;
let timerRingPercent = 100;

// SVG Progress Ring Selection & Calculation
let ringBar = null;
let circumference = 0;

// Initialize on DOM Load
document.addEventListener('DOMContentLoaded', () => {
    initClock();
    initTabs();
    initNotificationPermission();
    initModals();
    initAlarmForm();
    renderAlarms();
    initStopwatch();
    initTimer();
});

// ==========================================
// 1. CLOCK ENGINE
// ==========================================
function initClock() {
    const hoursEl = document.getElementById('clock-hours');
    const minutesEl = document.getElementById('clock-minutes');
    const secondsEl = document.getElementById('clock-seconds');
    const ampmEl = document.getElementById('clock-ampm');
    const dateEl = document.getElementById('clock-date');

    function updateClock() {
        const now = new Date();
        
        // Time format
        let hours = now.getHours();
        const minutes = String(now.getMinutes()).padStart(2, '0');
        const seconds = String(now.getSeconds()).padStart(2, '0');
        const ampm = hours >= 12 ? 'PM' : 'AM';
        
        // Convert to 12-hour format
        hours = hours % 12;
        hours = hours ? hours : 12; // '0' should be '12'
        const hoursStr = String(hours).padStart(2, '0');

        hoursEl.textContent = hoursStr;
        minutesEl.textContent = minutes;
        secondsEl.textContent = seconds;
        ampmEl.textContent = ampm;

        // Date format
        const options = { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' };
        dateEl.textContent = now.toLocaleDateString('ko-KR', options);

        // Check alarms every second
        checkAlarms(now);
    }

    updateClock();
    setInterval(updateClock, 1000);
}

// ==========================================
// 2. TAB SYSTEM
// ==========================================
function initTabs() {
    const navItems = document.querySelectorAll('.nav-item');
    const tabPanels = document.querySelectorAll('.tab-panel');

    navItems.forEach(item => {
        item.addEventListener('click', () => {
            const tabName = item.getAttribute('data-tab');
            activeTab = tabName;

            // Update Nav UI
            navItems.forEach(nav => nav.classList.remove('active'));
            item.classList.add('active');

            // Update Panels
            tabPanels.forEach(panel => panel.classList.remove('active'));
            document.getElementById(`tab-${tabName}`).classList.add('active');
        });
    });
}

// ==========================================
// 3. WINDOWS NOTIFICATION SYSTEM
// ==========================================
function initNotificationPermission() {
    const permissionBtn = document.getElementById('permission-btn');
    const statusText = permissionBtn.querySelector('.status-text');

    function updateStatus() {
        if (!("Notification" in window)) {
            permissionBtn.classList.remove('warning', 'success');
            permissionBtn.classList.add('warning');
            statusText.textContent = "알림 미지원 브라우저";
            return;
        }

        if (Notification.permission === "granted") {
            permissionBtn.classList.remove('warning');
            permissionBtn.classList.add('success');
            statusText.textContent = "알림 활성화됨";
        } else if (Notification.permission === "denied") {
            permissionBtn.classList.remove('success');
            permissionBtn.classList.add('warning');
            statusText.textContent = "알림 차단됨 (클릭하여 설정)";
        } else {
            permissionBtn.classList.remove('success');
            permissionBtn.classList.add('warning');
            statusText.textContent = "알림 권한 필요";
        }
    }

    permissionBtn.addEventListener('click', () => {
        if (!("Notification" in window)) return;
        
        Notification.requestPermission().then(permission => {
            updateStatus();
            if (permission === "granted") {
                new Notification("Antigravity Alarm", {
                    body: "데스크톱 알림이 활성화되었습니다!",
                    icon: "https://cdn-icons-png.flaticon.com/512/1827/1827347.png"
                });
            }
        });
    });

    updateStatus();
}

function showWindowsNotification(title, body) {
    if ("Notification" in window && Notification.permission === "granted") {
        new Notification(title, {
            body: body,
            requireInteraction: true,
            silent: true // Custom synth plays sound, so browser notification should be silent
        });
    }
}

// ==========================================
// 4. WEB AUDIO SYNTHESIZER (ALARM SOUNDS)
// ==========================================
function startAlarmSound() {
    if (isRinging) return;
    isRinging = true;

    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }

    // Melodic Arpeggio pattern (C5 -> E5 -> G5 -> C6)
    const melody = [523.25, 659.25, 783.99, 1046.50];
    let noteIdx = 0;

    function playNote() {
        if (!isRinging) return;

        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();

        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);

        // Electronic Synth Sound Wave
        osc.type = 'triangle'; 
        
        // Cycle notes
        const freq = melody[noteIdx % melody.length];
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);

        // Gentle volume envelope to prevent clicking
        gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0.25, audioCtx.currentTime + 0.05);
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);

        osc.start(audioCtx.currentTime);
        osc.stop(audioCtx.currentTime + 0.4);

        noteIdx++;
    }

    // Play chime every 350ms
    playNote();
    alarmSoundInterval = setInterval(playNote, 350);
}

function stopAlarmSound() {
    isRinging = false;
    if (alarmSoundInterval) {
        clearInterval(alarmSoundInterval);
        alarmSoundInterval = null;
    }
}

// ==========================================
// 5. ALARM CORE LOGIC
// ==========================================
function initModals() {
    const addBtn = document.getElementById('btn-add-alarm');
    const closeBtn = document.getElementById('btn-close-modal');
    const cancelBtn = document.getElementById('btn-cancel-alarm');
    const modal = document.getElementById('alarm-modal');

    addBtn.addEventListener('click', () => {
        editingAlarmId = null;
        document.getElementById('modal-title').textContent = '새 알람 추가';
        resetAlarmForm();
        modal.classList.remove('hidden');
    });

    const closeModal = () => modal.classList.add('hidden');
    closeBtn.addEventListener('click', closeModal);
    cancelBtn.addEventListener('click', closeModal);
}

function initAlarmForm() {
    const hourSelect = document.getElementById('alarm-input-hour');
    const minSelect = document.getElementById('alarm-input-minute');
    const dayBtns = document.querySelectorAll('.day-btn');
    const saveBtn = document.getElementById('btn-save-alarm');

    // Populate hours (01-12)
    for (let i = 1; i <= 12; i++) {
        const opt = document.createElement('option');
        opt.value = i;
        opt.textContent = String(i).padStart(2, '0');
        hourSelect.appendChild(opt);
    }

    // Populate minutes (00-59)
    for (let i = 0; i < 60; i++) {
        const opt = document.createElement('option');
        opt.value = i;
        opt.textContent = String(i).padStart(2, '0');
        minSelect.appendChild(opt);
    }

    // Day Buttons Click Toggle
    dayBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const day = parseInt(btn.getAttribute('data-day'));
            if (selectedDays.includes(day)) {
                selectedDays = selectedDays.filter(d => d !== day);
                btn.classList.remove('selected');
            } else {
                selectedDays.push(day);
                btn.classList.add('selected');
            }
        });
    });

    // Save Action
    saveBtn.addEventListener('click', () => {
        const hour = parseInt(hourSelect.value);
        const minute = parseInt(minSelect.value);
        const ampm = document.getElementById('alarm-input-ampm').value;
        const label = document.getElementById('alarm-input-label').value.trim() || '알람';
        const snooze = document.getElementById('alarm-input-snooze').checked;

        // Convert to 24-hour style for internal check
        let hour24 = hour;
        if (ampm === 'PM' && hour < 12) hour24 += 12;
        if (ampm === 'AM' && hour === 12) hour24 = 0;

        if (editingAlarmId) {
            // Edit existing
            alarms = alarms.map(al => {
                if (al.id === editingAlarmId) {
                    return { ...al, hour24, hour, minute, ampm, label, days: [...selectedDays], snooze, active: true };
                }
                return al;
            });
        } else {
            // Create new
            const newAlarm = {
                id: Date.now().toString(),
                hour24,
                hour,
                minute,
                ampm,
                label,
                days: [...selectedDays],
                snooze,
                active: true,
                snoozeTime: null // Temporarily set when snoozed
            };
            alarms.push(newAlarm);
        }

        saveAlarms();
        renderAlarms();
        document.getElementById('alarm-modal').classList.add('hidden');
    });
}

function resetAlarmForm() {
    const now = new Date();
    let currentHour = now.getHours();
    const currentMin = now.getMinutes();
    const currentAmpm = currentHour >= 12 ? 'PM' : 'AM';

    currentHour = currentHour % 12;
    currentHour = currentHour ? currentHour : 12;

    document.getElementById('alarm-input-hour').value = currentHour;
    document.getElementById('alarm-input-minute').value = currentMin;
    document.getElementById('alarm-input-ampm').value = currentAmpm;
    document.getElementById('alarm-input-label').value = '';
    document.getElementById('alarm-input-snooze').checked = true;

    selectedDays = [];
    document.querySelectorAll('.day-btn').forEach(btn => btn.classList.remove('selected'));
}

function saveAlarms() {
    localStorage.setItem('alarms', JSON.stringify(alarms));
}

function renderAlarms() {
    const listContainer = document.getElementById('alarms-list');
    listContainer.innerHTML = '';

    if (alarms.length === 0) {
        listContainer.innerHTML = `
            <div class="no-alarms">
                <i class="fa-regular fa-bell-slash"></i>
                <p>등록된 알람이 없습니다. 새 알람을 만들어보세요.</p>
            </div>
        `;
        return;
    }

    // Sort by time
    alarms.sort((a, b) => (a.hour24 * 60 + a.minute) - (b.hour24 * 60 + b.minute));

    alarms.forEach(alarm => {
        const card = document.createElement('div');
        card.className = `alarm-card ${alarm.active ? '' : 'inactive'}`;
        card.dataset.id = alarm.id;

        const dayLabels = ['일', '월', '화', '수', '목', '금', '토'];
        let daysStr = '매일';
        if (alarm.days.length > 0 && alarm.days.length < 7) {
            daysStr = alarm.days.map(d => dayLabels[d]).join(', ');
        } else if (alarm.days.length === 0) {
            daysStr = '한 번만';
        }

        const hourStr = String(alarm.hour).padStart(2, '0');
        const minStr = String(alarm.minute).padStart(2, '0');

        card.innerHTML = `
            <div class="alarm-card-header">
                <div>
                    <div class="alarm-card-time">
                        <span class="alarm-time-digits">${hourStr}:${minStr}</span>
                        <span class="alarm-time-ampm">${alarm.ampm}</span>
                    </div>
                    <div class="alarm-card-label">${escapeHtml(alarm.label)}</div>
                </div>
                <div class="toggle-switch">
                    <input type="checkbox" id="toggle-${alarm.id}" ${alarm.active ? 'checked' : ''}>
                    <label for="toggle-${alarm.id}" class="toggle-label"></label>
                </div>
            </div>
            <div class="alarm-card-footer">
                <span class="alarm-card-days"><i class="fa-regular fa-calendar-days"></i> ${daysStr}</span>
                <button class="alarm-delete-btn" onclick="deleteAlarm('${alarm.id}')">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `;

        // Toggle Event
        const checkbox = card.querySelector('input[type="checkbox"]');
        checkbox.addEventListener('change', (e) => {
            toggleAlarmActive(alarm.id, e.target.checked);
        });

        // Edit on card click (excluding controls)
        card.addEventListener('click', (e) => {
            if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'LABEL' && !e.target.closest('.alarm-delete-btn')) {
                openEditModal(alarm);
            }
        });

        listContainer.appendChild(card);
    });
}

function toggleAlarmActive(id, isActive) {
    alarms = alarms.map(al => {
        if (al.id === id) {
            return { ...al, active: isActive, snoozeTime: null };
        }
        return al;
    });
    saveAlarms();
    renderAlarms();
}

function deleteAlarm(id) {
    alarms = alarms.filter(al => al.id !== id);
    saveAlarms();
    renderAlarms();
}

function openEditModal(alarm) {
    editingAlarmId = alarm.id;
    document.getElementById('modal-title').textContent = '알람 편집';
    
    document.getElementById('alarm-input-hour').value = alarm.hour;
    document.getElementById('alarm-input-minute').value = alarm.minute;
    document.getElementById('alarm-input-ampm').value = alarm.ampm;
    document.getElementById('alarm-input-label').value = alarm.label;
    document.getElementById('alarm-input-snooze').checked = alarm.snooze;

    selectedDays = [...alarm.days];
    document.querySelectorAll('.day-btn').forEach(btn => {
        const day = parseInt(btn.getAttribute('data-day'));
        if (selectedDays.includes(day)) {
            btn.classList.add('selected');
        } else {
            btn.classList.remove('selected');
        }
    });

    document.getElementById('alarm-modal').classList.remove('hidden');
}

// Check Alarms loop (Called once a second)
function checkAlarms(now) {
    if (isRinging) return; // Wait for current alarm resolution

    const currentHour24 = now.getHours();
    const currentMin = now.getMinutes();
    const currentSec = now.getSeconds();
    const currentDay = now.getDay();

    alarms.forEach(alarm => {
        if (!alarm.active) return;

        // 1. Regular check (only triggers at sec 0)
        let isTimeMatch = (alarm.hour24 === currentHour24 && alarm.minute === currentMin && currentSec === 0);
        let isDayMatch = (alarm.days.length === 0 || alarm.days.includes(currentDay));

        // 2. Snooze check (triggers when snooze target time is reached)
        let isSnoozeMatch = false;
        if (alarm.snoozeTime) {
            const snoozeDate = new Date(alarm.snoozeTime);
            isSnoozeMatch = (
                snoozeDate.getHours() === currentHour24 &&
                snoozeDate.getMinutes() === currentMin &&
                currentSec === 0
            );
        }

        if ((isTimeMatch && isDayMatch) || isSnoozeMatch) {
            triggerAlarm(alarm);
        }
    });
}

function triggerAlarm(alarm) {
    currentRingingAlarm = alarm;
    
    // Show Full screen Alert
    const screen = document.getElementById('alarm-trigger-screen');
    const ampmStr = alarm.hour24 >= 12 ? '오후' : '오전';
    const timeText = `${String(alarm.hour).padStart(2, '0')}:${String(alarm.minute).padStart(2, '0')}`;
    
    document.getElementById('trigger-current-time').textContent = timeText;
    document.getElementById('trigger-alarm-title').textContent = alarm.label || '알람 울림';
    
    const dayLabels = ['일', '월', '화', '수', '목', '금', '토'];
    const daysText = alarm.days.length > 0 ? alarm.days.map(d => dayLabels[d]).join(', ') : '한 번만';
    document.getElementById('trigger-alarm-details').textContent = `${ampmStr} ${timeText} • ${daysText}`;

    // Show Snooze button only if snooze is enabled
    const snoozeBtn = document.getElementById('btn-trigger-snooze');
    if (alarm.snooze) {
        snoozeBtn.classList.remove('hidden');
    } else {
        snoozeBtn.classList.add('hidden');
    }

    screen.classList.remove('hidden');
    
    // Play Audio Synthesizer
    startAlarmSound();

    // Trigger Windows Notification
    showWindowsNotification(alarm.label || "알람 울림", `${ampmStr} ${timeText} 알람이 울립니다!`);
}

// Alarm Trigger Actions
document.getElementById('btn-trigger-dismiss').addEventListener('click', () => {
    dismissRingingAlarm();
});

document.getElementById('btn-trigger-snooze').addEventListener('click', () => {
    snoozeRingingAlarm();
});

function dismissRingingAlarm() {
    stopAlarmSound();
    document.getElementById('alarm-trigger-screen').classList.add('hidden');

    if (currentRingingAlarm) {
        // If it's a one-time alarm (no repeated days), turn it off
        if (currentRingingAlarm.days.length === 0) {
            toggleAlarmActive(currentRingingAlarm.id, false);
        } else {
            // Reset snooze time
            alarms = alarms.map(al => {
                if (al.id === currentRingingAlarm.id) {
                    return { ...al, snoozeTime: null };
                }
                return al;
            });
            saveAlarms();
        }
        currentRingingAlarm = null;
    }
}

function snoozeRingingAlarm() {
    stopAlarmSound();
    document.getElementById('alarm-trigger-screen').classList.add('hidden');

    if (currentRingingAlarm) {
        // Schedule snooze for 5 minutes in the future
        const now = new Date();
        const snoozeTarget = new Date(now.getTime() + 5 * 60 * 1000); // 5 minutes

        alarms = alarms.map(al => {
            if (al.id === currentRingingAlarm.id) {
                return { ...al, snoozeTime: snoozeTarget.getTime() };
            }
            return al;
        });

        saveAlarms();
        
        // Show status feedback
        showWindowsNotification("알람 스누즈 설정", "5분 뒤에 다시 울립니다.");
        currentRingingAlarm = null;
    }
}

// ==========================================
// 6. STOPWATCH COMPONENT
// ==========================================
function initStopwatch() {
    const minEl = document.getElementById('sw-min');
    const secEl = document.getElementById('sw-sec');
    const msEl = document.getElementById('sw-ms');
    const startBtn = document.getElementById('btn-sw-start');
    const lapBtn = document.getElementById('btn-sw-lap');
    const resetBtn = document.getElementById('btn-sw-reset');
    const lapsList = document.getElementById('sw-laps');

    startBtn.addEventListener('click', () => {
        if (swInterval) {
            // Pause
            clearInterval(swInterval);
            swInterval = null;
            swElapsedTime += Date.now() - swStartTime;
            startBtn.innerHTML = '<i class="fa-solid fa-play"></i> 시작';
            lapBtn.disabled = true;
        } else {
            // Start
            swStartTime = Date.now();
            swInterval = setInterval(updateStopwatch, 10);
            startBtn.innerHTML = '<i class="fa-solid fa-pause"></i> 일시정지';
            lapBtn.disabled = false;
        }
    });

    lapBtn.addEventListener('click', () => {
        if (!swInterval) return;
        
        const currentLapTime = Date.now() - swStartTime + swElapsedTime;
        swLaps.unshift(currentLapTime); // add new lap to beginning
        
        // Render Laps
        renderLaps();
    });

    resetBtn.addEventListener('click', () => {
        clearInterval(swInterval);
        swInterval = null;
        swStartTime = 0;
        swElapsedTime = 0;
        swLaps = [];
        
        minEl.textContent = '00';
        secEl.textContent = '00';
        msEl.textContent = '00';
        
        startBtn.innerHTML = '<i class="fa-solid fa-play"></i> 시작';
        lapBtn.disabled = true;
        lapsList.innerHTML = '';
    });

    function updateStopwatch() {
        const diff = Date.now() - swStartTime + swElapsedTime;
        
        const ms = Math.floor((diff % 1000) / 10);
        const sec = Math.floor((diff / 1000) % 60);
        const min = Math.floor((diff / (1000 * 60)) % 60);

        minEl.textContent = String(min).padStart(2, '0');
        secEl.textContent = String(sec).padStart(2, '0');
        msEl.textContent = String(ms).padStart(2, '0');
    }

    function renderLaps() {
        lapsList.innerHTML = '';
        swLaps.forEach((lap, idx) => {
            const formatted = formatTimeMs(lap);
            const li = document.createElement('li');
            li.className = 'lap-item';
            li.innerHTML = `
                <span class="lap-number">랩 ${swLaps.length - idx}</span>
                <span class="lap-time">${formatted}</span>
            `;
            lapsList.appendChild(li);
        });
    }
}

function formatTimeMs(msVal) {
    const ms = Math.floor((msVal % 1000) / 10);
    const sec = Math.floor((msVal / 1000) % 60);
    const min = Math.floor((msVal / (1000 * 60)) % 60);
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}

// ==========================================
// 7. TIMER COMPONENT
// ==========================================
function initTimer() {
    const hrInput = document.getElementById('timer-hr');
    const minInput = document.getElementById('timer-min');
    const secInput = document.getElementById('timer-sec');
    const startBtn = document.getElementById('btn-timer-start');
    const pauseBtn = document.getElementById('btn-timer-pause');
    const cancelBtn = document.getElementById('btn-timer-cancel');
    const setupView = document.getElementById('timer-setup-view');
    const runningView = document.getElementById('timer-running-view');
    const countdownEl = document.getElementById('timer-countdown');

    // Progress Ring Initial Setup
    ringBar = document.querySelector('.progress-ring-bar');
    const radius = ringBar.r.baseVal.value;
    circumference = radius * 2 * Math.PI;
    ringBar.style.strokeDasharray = `${circumference} ${circumference}`;
    ringBar.style.strokeDashoffset = circumference;

    startBtn.addEventListener('click', () => {
        const hrs = parseInt(hrInput.value) || 0;
        const mins = parseInt(minInput.value) || 0;
        const secs = parseInt(secInput.value) || 0;

        timerDuration = (hrs * 3600) + (mins * 60) + secs;
        if (timerDuration <= 0) {
            alert('유효한 시간을 설정해 주세요.');
            return;
        }

        timerTimeLeft = timerDuration;
        isTimerPaused = false;
        
        setupView.classList.add('hidden');
        runningView.classList.remove('hidden');

        updateTimerDisplay();
        setTimerProgress(100);

        timerInterval = setInterval(updateTimer, 1000);
        pauseBtn.innerHTML = '<i class="fa-solid fa-pause"></i> 일시정지';
    });

    pauseBtn.addEventListener('click', () => {
        if (isTimerPaused) {
            // Resume
            isTimerPaused = false;
            timerInterval = setInterval(updateTimer, 1000);
            pauseBtn.innerHTML = '<i class="fa-solid fa-pause"></i> 일시정지';
        } else {
            // Pause
            isTimerPaused = true;
            clearInterval(timerInterval);
            pauseBtn.innerHTML = '<i class="fa-solid fa-play"></i> 재개';
        }
    });

    cancelBtn.addEventListener('click', () => {
        resetTimerState();
    });

    function updateTimer() {
        if (timerTimeLeft <= 0) {
            triggerTimerEnd();
            return;
        }

        timerTimeLeft--;
        updateTimerDisplay();

        const pct = (timerTimeLeft / timerDuration) * 100;
        setTimerProgress(pct);
    }

    function updateTimerDisplay() {
        const hrs = Math.floor(timerTimeLeft / 3600);
        const mins = Math.floor((timerTimeLeft % 3600) / 60);
        const secs = timerTimeLeft % 60;
        countdownEl.textContent = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }

    function setTimerProgress(percent) {
        const offset = circumference - (percent / 100 * circumference);
        ringBar.style.strokeDashoffset = offset;
    }

    function triggerTimerEnd() {
        resetTimerState();
        
        // Timer Alarm trigger using local synthesizer & notification
        startAlarmSound();

        // Custom Overlay for Timer Ring
        const timerAlarm = {
            id: 'timer-alert',
            hour24: 0,
            hour: 0,
            minute: 0,
            ampm: '',
            label: '타이머 종료!',
            days: [],
            snooze: false,
            active: true
        };
        triggerAlarm(timerAlarm);
    }

    function resetTimerState() {
        clearInterval(timerInterval);
        timerInterval = null;
        timerDuration = 0;
        timerTimeLeft = 0;
        isTimerPaused = false;
        
        setupView.classList.remove('hidden');
        runningView.classList.add('hidden');
        setTimerProgress(100);
    }
}

// ==========================================
// UTILITY FUNCTIONS
// ==========================================
function escapeHtml(str) {
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
