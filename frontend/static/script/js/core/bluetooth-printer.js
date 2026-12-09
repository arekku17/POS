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

    class ThermalPrinter {
        constructor() {
            this.printCharacteristic = null;
            this.printDevice = null;
            // 128 bytes avoids overflowing the buffer of BLE thermal printers.
            this.batchSize = 128;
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

        async sendBatch(data) {
            if (!this.printCharacteristic) {
                throw new Error('Printer is not connected.');
            }
            var characteristic = this.printCharacteristic;
            for (var index = 0; index < data.length; index += this.batchSize) {
                var chunk = data.slice(index, index + this.batchSize);
                // Write without response when supported: no duplicate lines from ACK retries.
                if (characteristic.writeValueWithoutResponse) {
                    await characteristic.writeValueWithoutResponse(chunk);
                } else {
                    await characteristic.writeValue(chunk);
                }
                await delay(15);
            }
        }

        async print(data) {
            await this.sendBatch(data);
            return { success: true };
        }
    }

    window.ThermalPrinter = ThermalPrinter;
}());
