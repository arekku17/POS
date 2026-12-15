/* Web Bluetooth (BLE) thermal printer transport.
 *
 * Talks to printers that expose the 0x18F0 print service with the 0x2AF1
 * write characteristic. Data is written in small chunks so cheap BLE
 * printers do not overflow their buffer. Wrapped so the page bundle does not
 * leak a global `delay`, and exported on window (there is no CommonJS here). */
(function () {
    'use strict';
    var SERVICE = '000018f0-0000-1000-8000-00805f9b34fb';
    var CHARACTERISTIC = '00002af1-0000-1000-8000-00805f9b34fb';
    var delay = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); };
    // Payload of one BLE packet at the default ATT MTU (23 - 3 bytes of header).
    var SAFE_CHUNK = 20;

    /* Chrome on Windows often keeps the default 23-byte ATT MTU with cheap BLE
       printers, and Windows does not split a write-without-response that is
       longer than one packet: the rest of a 128-byte chunk is lost. Inside a
       raster image that shows up as blank bands and jumps in the receipt,
       while iOS and Android (larger MTU) print the same bytes fine. */
    function isWindows() {
        var uad = navigator.userAgentData;
        if (uad && uad.platform) return /windows/i.test(uad.platform);
        return /Windows/i.test(navigator.userAgent || '');
    }

    function savedChunk() {
        var value = null;
        try { value = parseInt(localStorage.getItem('bt_printer_chunk'), 10); } catch (_) { /* private mode */ }
        return value >= SAFE_CHUNK && value <= 512 ? value : null;
    }

    class ThermalPrinter {
        constructor() {
            this.printCharacteristic = null;
            this.printDevice = null;
            // 128 bytes avoids overflowing the buffer of BLE thermal printers;
            // Windows sends one packet per write (see isWindows above).
            // localStorage bt_printer_chunk overrides it for an odd printer.
            this.batchSize = savedChunk() || (isWindows() ? SAFE_CHUNK : 128);
            this.onConnected = function () {};
            this.onDisconnected = function () {};
            // Stable bound references so the listeners can be removed again.
            this._onDisconnectedBound = this._disconnected.bind(this);
            this._onAdvertisementReceivedBound = this._onAdvertisementReceived.bind(this);
        }

        static isSupported() {
            return !!(window.isSecureContext && navigator.bluetooth && navigator.bluetooth.requestDevice);
        }

        isConnected() {
            return !!(this.printCharacteristic && this.printDevice && this.printDevice.gatt && this.printDevice.gatt.connected);
        }

        async connect(cachedDevice) {
            if (cachedDevice === undefined) cachedDevice = this.printDevice;
            if (this.isConnected()) {
                this.onConnected(this.printDevice);
                return;
            }
            try {
                var device = cachedDevice || await navigator.bluetooth.requestDevice({
                    filters: [{ services: [SERVICE] }]
                });
                this.printDevice = device;

                device.removeEventListener('gattserverdisconnected', this._onDisconnectedBound);
                device.removeEventListener('advertisementreceived', this._onAdvertisementReceivedBound);

                var server = await device.gatt.connect();

                device.addEventListener('gattserverdisconnected', this._onDisconnectedBound);
                device.addEventListener('advertisementreceived', this._onAdvertisementReceivedBound);

                var service = await server.getPrimaryService(SERVICE);
                this.printCharacteristic = await service.getCharacteristic(CHARACTERISTIC);
                this.onConnected(this.printDevice);
            } catch (error) {
                this.printCharacteristic = null;
                // Keep a remembered device so a later retry does not ask again.
                if (!cachedDevice) this.printDevice = null;
                throw error;
            }
        }

        async disconnect() {
            var device = this.printDevice;
            if (!device) return;
            // Remove the listeners first so a manual disconnect does not reconnect.
            device.removeEventListener('gattserverdisconnected', this._onDisconnectedBound);
            device.removeEventListener('advertisementreceived', this._onAdvertisementReceivedBound);
            if (device.unwatchAdvertisements) {
                try { device.unwatchAdvertisements(); } catch (_) { /* not watching */ }
            }
            if (device.gatt && device.gatt.connected) device.gatt.disconnect();
            this.printCharacteristic = null;
            this.printDevice = null;
            this.onDisconnected(device);
        }

        _disconnected() {
            this.printCharacteristic = null;
            this.onDisconnected(this.printDevice);
            // Reconnect when the printer advertises again (switched back on).
            if (this.printDevice && this.printDevice.watchAdvertisements) {
                this.printDevice.watchAdvertisements().catch(function () { /* unsupported */ });
            }
        }

        _onAdvertisementReceived() {
            var device = this.printDevice;
            if (!device || this.isConnected()) return;
            if (device.unwatchAdvertisements) {
                try { device.unwatchAdvertisements(); } catch (_) { /* not watching */ }
            }
            // A bare gatt.connect() would leave the characteristic unset.
            this.connect(device).catch(function (error) {
                console.warn('[bluetooth-printer] reconnect failed:', error.message);
            });
        }

        async writeChunk(chunk) {
            var characteristic = this.printCharacteristic;
            if (!characteristic) throw new Error('Printer is not connected.');
            // Write without response when supported: no duplicate lines from ACK retries.
            if (characteristic.writeValueWithoutResponse && !(characteristic.properties && characteristic.properties.writeWithoutResponse === false)) {
                await characteristic.writeValueWithoutResponse(chunk);
            } else {
                await characteristic.writeValue(chunk);
            }
        }

        async sendBatch(data) {
            if (!this.printCharacteristic) {
                throw new Error('Printer is not connected.');
            }
            var index = 0;
            var sinceRest = 0;
            while (index < data.length) {
                var size = this.batchSize;
                var chunk = data.slice(index, index + size);
                try {
                    await this.writeChunk(chunk);
                } catch (error) {
                    // A chunk longer than the link allows: retry it, and the
                    // rest of the job, one packet at a time.
                    if (size <= SAFE_CHUNK || !this.printCharacteristic) throw error;
                    this.batchSize = SAFE_CHUNK;
                    continue;
                }
                index += chunk.length;
                sinceRest += chunk.length;
                // Pace by bytes, not by writes, so small packets keep the same
                // steady flow (~8 KB/s) without flooding the printer's buffer.
                if (sinceRest >= 128) {
                    sinceRest = 0;
                    await delay(15);
                }
            }
        }

        async print(data) {
            await this.sendBatch(data);
            return { success: true };
        }
    }

    window.ThermalPrinter = ThermalPrinter;
}());
