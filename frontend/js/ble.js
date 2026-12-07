// SSV Stoparica - Bluetooth Low Energy (BLE) Hardware Integration

const DEFAULT_SVC = '12345678-1234-1234-1234-123456789012';
const DEFAULT_CHR = '12345678-1234-1234-1234-123456789abc';

let _isConnecting = false;
let _bleGeneration = 0;
let _connectedUUIDs = null;
let _reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 5;

// BLE confirm dialog helpers
function bleConfirmResolve(v) {
  if (v) {
    if (typeof unlockAudio === 'function') unlockAudio();
    const cb = document.getElementById('bleNoShow');
    if (cb && cb.checked) localStorage.setItem('ssv_ble_noshow', '1');
  }
  const modal = document.getElementById('bleConfirmModal');
  if (modal) modal.classList.remove('open');
  if (_bleConfirmResolve) { _bleConfirmResolve(v); _bleConfirmResolve = null; }
}

function showBleConfirm() {
  if (localStorage.getItem('ssv_ble_noshow') === '1') return Promise.resolve(true);
  return new Promise(resolve => {
    _bleConfirmResolve = resolve;
    const cb = document.getElementById('bleNoShow');
    if (cb) cb.checked = false;
    const modal = document.getElementById('bleConfirmModal');
    if (modal) modal.classList.add('open');
  });
}

function canonicalBleUUID(value) {
  if (typeof value !== 'string') return null;
  const uuid = value.toLowerCase();
  if (/^[0-9a-f]{4}$/.test(uuid)) return '0000' + uuid + '-0000-1000-8000-00805f9b34fb';
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(uuid) ? uuid : null;
}

function getDeviceUUIDs() {
  const params = new URLSearchParams(location.search);
  const qrService = canonicalBleUUID(params.get('device'));
  const qrCharacteristic = canonicalBleUUID(params.get('char'));
  if (qrService && qrCharacteristic) {
    sessionStorage.setItem('ssv_svc', qrService);
    sessionStorage.setItem('ssv_chr', qrCharacteristic);
  }
  const sources = [
    [sessionStorage.getItem('ssv_svc'), sessionStorage.getItem('ssv_chr')],
    [savedDevices[0]?.svc_uuid, savedDevices[0]?.char_uuid],
    [localStorage.getItem('ssv_svc'), localStorage.getItem('ssv_chr')],
  ];
  for (const [service, characteristic] of sources) {
    const svc = canonicalBleUUID(service);
    const chr = canonicalBleUUID(characteristic);
    if (svc && chr) return { svc, chr };
  }
  return { svc: DEFAULT_SVC, chr: DEFAULT_CHR };
}

async function fetchDevices() {
  const token = authToken;
  if (!token) return;
  try {
    const devices = await apiGet('/devices', token);
    if (token !== authToken) return;
    savedDevices = devices;
    updateDevicesUI();
    if (savedDevices.length > 0) {
      const dev = savedDevices[0];
      const descEl = document.getElementById('bleDeviceDesc');
      if (descEl && (!bleDevice || !bleDevice.gatt?.connected)) {
        descEl.textContent = dev.friendly_name || 'Moja naprava';
      }
    }
  } catch (e) {
    console.warn('BLE: Napaka pri nalaganju naprav:', e.message);
  }
}

async function saveCurrentDevice() {
  if (!bleChar || !_connectedUUIDs) {
    showToast('Ni aktivne naprave za shranjevanje.');
    return;
  }
  const { svc, chr } = _connectedUUIDs;
  try {
    await apiPost('/devices', { svc_uuid: svc, char_uuid: chr, friendly_name: bleDevice ? bleDevice.name : 'Moja naprava' });
    showToast('Naprava shranjena v račun.');
    fetchDevices();
  } catch (e) {
    showToast(e.message);
  }
}

async function removeDevice(id) {
  try {
    await apiDelete('/devices/' + id);
    showToast('Naprava odstranjena.');
    fetchDevices();
  } catch (e) {
    showToast(e.message);
  }
}

function setDot(state, label) {
  const dot = document.getElementById('bleDot');
  const lbl = document.getElementById('bleLabel');
  if (dot) dot.className = 'ble-dot' + (state ? ' ' + state : '');
  if (lbl) lbl.textContent = label;
}

function findPairedDevice(known) {
  if (!Array.isArray(known)) return null;
  known = known.filter(device => device.id !== localStorage.getItem('ssv_forgotten_ble_id'));
  const pairedId = localStorage.getItem('ssv_ble_id');
  const previous = known.find(device => device.id === pairedId);
  if (previous) return previous;
  const targetFriendly = (savedDevices[0]?.friendly_name || localStorage.getItem('ssv_friendly_name') || '').toLowerCase();
  if (targetFriendly) {
    const match = known.find(d => d.name && (d.name.toLowerCase() === targetFriendly || d.name.toLowerCase().includes(targetFriendly)));
    if (match) return match;
  }
  const ssvMatch = known.find(d => d.name && d.name.toLowerCase().startsWith('ssv'));
  if (ssvMatch) return ssvMatch;
  if (known.length === 1) return known[0];
  return null;
}

async function bleConnect() {
  if (!navigator.bluetooth) {
    console.error('BLE: Web Bluetooth API is not supported in this browser context (requires HTTPS or localhost).');
    showToast('Web Bluetooth ni podprt v tem brskalniku');
    return;
  }
  if (bleChar) {
    console.log('BLE: Already connected to device:', bleDevice ? bleDevice.name : 'Unknown');
    return;
  }
  if (_isConnecting) {
    console.log('BLE: Connection attempt already in progress, please wait.');
    return;
  }
  _isConnecting = true;
  const generation = _bleGeneration;
  clearTimeout(reconnectTimer);
  const { svc, chr } = getDeviceUUIDs();
  _reconnectDelay = 2000;
  _reconnectAttempts = 0;
  if (_reconnectCountdownInterval) { clearInterval(_reconnectCountdownInterval); _reconnectCountdownInterval = null; }
  setDot('scanning', 'Išče napravo...');

  try {
    // The chooser must open during this click, before a reconnect attempt consumes the gesture.
    const filters = [{ namePrefix: 'SSV' }];
    const friendly = savedDevices[0]?.friendly_name || localStorage.getItem('ssv_friendly_name');
    if (friendly && !friendly.toUpperCase().startsWith('SSV')) filters.push({ namePrefix: friendly });
    if (svc !== DEFAULT_SVC) filters.push({ services: [svc] });
    const selected = await navigator.bluetooth.requestDevice({ filters, optionalServices: [svc] });
    if (generation !== _bleGeneration) return;
    bleDevice = selected;
    await bleGattConnect(svc, chr);
    if (generation !== _bleGeneration) return;
    localStorage.removeItem('ssv_forgotten_ble_id');
    showToast('BLE vzpostavljena ✓');
    const desc = document.getElementById('bleDeviceDesc');
    if (desc) desc.textContent = selected.name || 'SSV-STOP';
  } catch (e) {
    if (generation !== _bleGeneration) return;
    setDot('lost', 'Napaka - tapni za ponovni poskus');
    showToast('BLE: ' + (e.name === 'NotFoundError' ? 'Preklicano' : e.message));
  } finally { _isConnecting = false; }
}

function logDiagnosticInfo() {
  console.log('--- DIAGNOSTIC SYSTEM INFO ---');
  console.log('UserAgent:', navigator.userAgent);
  console.log('Platform:', navigator.platform);
  console.log('Bluetooth Supported:', !!navigator.bluetooth);
  if (bleDevice) {
    console.log('BLE Device Name:', bleDevice.name);
    console.log('BLE Device ID:', bleDevice.id);
    console.log('GATT Connected:', bleDevice.gatt?.connected);
  }
  const { svc, chr } = getDeviceUUIDs();
  console.log('Target Service UUID:', svc);
  console.log('Target Characteristic UUID:', chr);
  console.log('------------------------------');
}

async function bleGattConnect(svc, chr) {
  const device = bleDevice;
  if (!device) throw new Error('ESP2 ni izbran.');
  const generation = _bleGeneration;
  device.removeEventListener('gattserverdisconnected', onDisconn);
  let characteristic;
  try {
    const server = await device.gatt.connect();
    if (generation !== _bleGeneration) throw new Error('Povezava je preklicana.');
    const service = await server.getPrimaryService(svc);
    characteristic = await service.getCharacteristic(chr);
    await characteristic.startNotifications();
    if (generation !== _bleGeneration || !device.gatt.connected) throw new Error('Povezava je prekinjena.');
    characteristic.addEventListener('characteristicvaluechanged', onBleVal);
    device.addEventListener('gattserverdisconnected', onDisconn);
    bleServer = server;
    bleChar = characteristic;
    _connectedUUIDs = { svc, chr };
    localStorage.setItem('ssv_svc', svc);
    localStorage.setItem('ssv_chr', chr);
    localStorage.setItem('ssv_ble_id', device.id);
    localStorage.setItem('ssv_friendly_name', device.name || 'SSV-STOP');
    _reconnectAttempts = 0;
    _reconnectDelay = 2000;
    if (_reconnectCountdownInterval) { clearInterval(_reconnectCountdownInterval); _reconnectCountdownInterval = null; }
    setDot('connected', device.name || 'SSV-STOP');
    startRssiWatch();
  } catch (error) {
    characteristic?.removeEventListener('characteristicvaluechanged', onBleVal);
    device.removeEventListener('gattserverdisconnected', onDisconn);
    if (device.gatt.connected) device.gatt.disconnect();
    if (generation === _bleGeneration) {
      bleServer = null;
      bleChar = null;
      clearSignalUI();
    }
    throw error;
  }
}

function onBleVal(e) {
  if (e.target !== bleChar) return;
  if (!e.target.value || e.target.value.byteLength === 0) {
    console.log('BLE: Characteristic value changed, but payload is empty (0 bytes).');
    return;
  }
  const dataView = e.target.value;
  const rawVal = Array.from(new Uint8Array(dataView.buffer, dataView.byteOffset, dataView.byteLength));
  const opcode = dataView.getUint8(0);
  console.log('BLE: Characteristic value changed. Payload:', rawVal);
  if (opcode === 0x01) {
    if (isRunning) {
      let stopTimestamp = performance.now();
      if (dataView.byteLength >= 3) {
        const latencyMs = (dataView.getUint8(1) << 8) | dataView.getUint8(2);
        stopTimestamp -= latencyMs;
        console.log(`BLE: Stop signal (0x01) received with ${latencyMs}ms hardware latency compensation. Stopping stopwatch.`);
      } else {
        console.log('BLE: Stop signal (0x01) received without latency offset. Stopping stopwatch.');
      }
      handleStop('BLE', stopTimestamp);
    } else {
      console.log('BLE: Stop signal (0x01) received, but stopwatch is not running (redundant burst or late packet ignored).');
    }
  }
}

function onDisconn(event) {
  if (event.currentTarget !== bleDevice) return;
  bleChar?.removeEventListener('characteristicvaluechanged', onBleVal);
  console.warn('BLE: Device disconnected:', bleDevice ? bleDevice.name : 'Unknown');
  bleChar = null;
  bleServer = null;
  clearSignalUI();
  if (_rssiWatchAbort) { try { _rssiWatchAbort.abort(); } catch (_) {} _rssiWatchAbort = null; }
  _rssiEma = null;
  _reconnectAttempts = 0;
  _reconnectDelay = 2000;
  setDot('lost', 'Prekinjena - znova se povezujem...');
  clearTimeout(reconnectTimer);
  scheduleReconnect();
}

function startReconnectCountdown(ms) {
  if (_reconnectCountdownInterval) clearInterval(_reconnectCountdownInterval);
  const end = Date.now() + ms;
  _reconnectCountdownInterval = setInterval(() => {
    if (!bleDevice || bleChar) {
      clearInterval(_reconnectCountdownInterval);
      _reconnectCountdownInterval = null;
      return;
    }
    const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    if (remaining > 0) {
      setDot('lost', 'Prekinjena - znova v ' + remaining + 's');
    } else {
      clearInterval(_reconnectCountdownInterval);
      _reconnectCountdownInterval = null;
    }
  }, 500);
}

function scheduleReconnect() {
  if (!bleDevice || bleChar) return;
  _reconnectAttempts++;
  if (_reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
    console.log('BLE: Button appears to be turned off or out of range after ' + MAX_RECONNECT_ATTEMPTS + ' attempts. Pausing auto-reconnect.');
    if (_reconnectCountdownInterval) { clearInterval(_reconnectCountdownInterval); _reconnectCountdownInterval = null; }
    setDot('offline', 'ESP2 je izklopljen ali izven dosega (tapni za povezavo)');
    return;
  }
  console.log('BLE: Reconnect attempt ' + _reconnectAttempts + '/' + MAX_RECONNECT_ATTEMPTS + ' scheduled in ' + _reconnectDelay + 'ms.');
  startReconnectCountdown(_reconnectDelay);
  reconnectTimer = setTimeout(async () => {
    if (!bleDevice || bleChar || _isConnecting) return;
    _isConnecting = true;
    console.log('BLE: Attempting scheduled reconnect (' + _reconnectAttempts + '/' + MAX_RECONNECT_ATTEMPTS + ')...');
    setDot('scanning', 'Znova se povezujem (' + _reconnectAttempts + '/' + MAX_RECONNECT_ATTEMPTS + ')...');
    const { svc, chr } = _connectedUUIDs || getDeviceUUIDs();
    const generation = _bleGeneration;
    try {
      await bleGattConnect(svc, chr);
      _reconnectDelay = 2000;
      _reconnectAttempts = 0;
    } catch (e) {
      if (generation !== _bleGeneration) return;
      console.warn('BLE: Scheduled reconnect attempt failed:', e);
      _reconnectDelay = Math.min(_reconnectDelay * 2, 10000);
      scheduleReconnect();
    } finally {
      _isConnecting = false;
    }
  }, _reconnectDelay);
}

function forgetDevice() {
  console.log('BLE: User request to forget device.');
  _bleGeneration++;
  clearTimeout(reconnectTimer);
  if (_reconnectCountdownInterval) { clearInterval(_reconnectCountdownInterval); _reconnectCountdownInterval = null; }
  _reconnectDelay = 2000;
  _reconnectAttempts = 0;
  if (_rssiWatchAbort) { try { _rssiWatchAbort.abort(); } catch (_) {} _rssiWatchAbort = null; }
  _rssiEma = null;
  clearSignalUI();
  bleChar?.removeEventListener('characteristicvaluechanged', onBleVal);
  if (bleDevice) {
    localStorage.setItem('ssv_forgotten_ble_id', bleDevice.id);
    bleDevice.removeEventListener('gattserverdisconnected', onDisconn);
    if (bleDevice.gatt?.connected) bleDevice.gatt.disconnect();
  }
  _connectedUUIDs = null;
  for (const key of ['ssv_svc', 'ssv_chr', 'ssv_friendly_name', 'ssv_ble_id']) localStorage.removeItem(key);
  bleDevice = null;
  bleChar = null;
  bleServer = null;
  sessionStorage.removeItem('ssv_svc');
  sessionStorage.removeItem('ssv_chr');
  setDot('', 'Tapni za povezavo z ESP2');
  const desc = document.getElementById('bleDeviceDesc');
  if (desc) desc.textContent = 'Ni shranjene naprave';
  showToast('Naprava pozabljena');
}

async function bleAutoConnect() {
  if (!navigator.bluetooth || bleChar || _isConnecting) return;
  _isConnecting = true;
  const generation = _bleGeneration;
  const { svc, chr } = getDeviceUUIDs();
  if (typeof navigator.bluetooth.getDevices === 'function') {
    try {
      console.log('BLE Auto-Connect: Checking for previously paired devices...');
      const known = await navigator.bluetooth.getDevices();
      if (generation !== _bleGeneration) return;
      const prev = findPairedDevice(known);
      if (prev) {
        console.log('BLE Auto-Connect: Found matching previously paired device:', prev.name, 'Attempting auto-reconnect...');
        setDot('scanning', 'Povezujem...');
        bleDevice = prev;
        let success = false;
        for (let attempt = 1; attempt <= 2; attempt++) {
          if (generation !== _bleGeneration) return;
          try {
            await bleGattConnect(svc, chr);
            success = true;
            break;
          } catch (err) {
            console.warn(`BLE Auto-Connect: Attempt ${attempt} failed:`, err.message);
            if (attempt < 2) await new Promise(r => setTimeout(r, 800));
          }
        }
        if (generation !== _bleGeneration) return;
        if (success) {
          showToast('BLE vzpostavljena ✓');
          const desc = document.getElementById('bleDeviceDesc');
          if (desc) desc.textContent = bleDevice.name || 'SSV-STOP';
        } else {
          setDot('', 'Tapni za povezavo z ESP2');
        }
      } else {
        console.log('BLE Auto-Connect: No previously paired devices found in browser permissions.');
        const friendly = savedDevices[0]?.friendly_name || localStorage.getItem('ssv_friendly_name');
        if (friendly) {
          setDot('', 'Tapni za povezavo: ' + friendly);
          const desc = document.getElementById('bleDeviceDesc');
          if (desc) desc.textContent = friendly;
        }
      }
    } catch (e) {
      console.log('BLE Auto-Connect: Auto-reconnect failed/ignored:', e.message);
      setDot('', 'Tapni za povezavo z ESP2');
    } finally {
      _isConnecting = false;
    }
  } else {
    _isConnecting = false;
  }
}
