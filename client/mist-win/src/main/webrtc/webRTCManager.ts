import { v4 } from 'uuid';
import * as fs from 'fs'
import * as path from 'path'
import WebSocket from 'ws';
import { RTCPeerConnection, RTCDataChannel } from '@koush/wrtc';
import AsyncLock from 'async-lock';

const MAX_BUFFER = 256 * 1024; // 256KB

type ClientConnection = {
    pc: RTCPeerConnection;
    dc: RTCDataChannel | null;
    remoteDeviceId: string;
    sessionId: string;
    sendDataLock: AsyncLock;
};

interface FileTransfer {
    name: string;
    size: number;
    totalChunks: number;
    receivedChunks: number;
    fileHandle: fs.promises.FileHandle | null;
    filePath: string;
}


export class WebRTCManager {

    private clientConnections: Map<string, ClientConnection> = new Map();
    private peerConnection: RTCPeerConnection | null = null;
    private datachannel: RTCDataChannel | null = null;
    private onConnectedCallback: (() => void) | null = null;
    private onDisconnectedCallback: (() => void) | null = null;
    private onDataCallback: ((message: string) => void) | null = null;
    private ws: WebSocket | null = null;
    private activeTransfers: Map<string, FileTransfer> = new Map();

    private sendDataLock = new AsyncLock();

    constructor(private serverURL: string, private deviceID: string) {}

    // Connect to the signaling server
    async connectToSignalingServer(accessToken: string) {
        // WebSocket protocol does not support sending custom headers directly
        const wsUrl = `${this.serverURL}/ws/signal`;
        // Pass the TLS option to disable certificate verification (development only!)
        this.ws = new WebSocket(wsUrl, { rejectUnauthorized: false });

        // To send authentication data, you can use a query parameter as a workaround
        this.ws.onopen = () => {
            const authData = {
                access_token: accessToken,
                device_id: this.deviceID,
            };
            this.ws?.send(JSON.stringify(authData));
            this.ws?.addEventListener('message', (event) => {
                console.log('Message from WebSocket:', event.data);
            });
        };

        this.ws.onmessage = (event) => {
            console.log('Message from WebSocket:', event.data);
            // Handle incoming messages
            try {
                const message = JSON.parse(event.data);
                this.handleSignalingMessage(message);
            } catch (error) {
                console.error('Error processing websocket message:', error);
            }
        }

        this.ws.onclose = (event) => {
            console.log('WebSocket connection closed:', event.code, event.reason);
            // Auto-reconnect logic could go here
        };

        this.ws.onerror = (error) => {
            console.error('WebSocket error:', error);
        };

        // 
        return () => {
            if (this.ws) {
                this.ws.close();
            }
        }
    }

    // Connect to another device
    async createPeerConnection(remoteDeviceID: string) {
        // Create a new RTCPeerConnection
        this.peerConnection = new RTCPeerConnection({
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302', },
                { urls: 'stun:stun1.l.google.com:19302', },
            ],
        });

        // Create a data channel
        this.datachannel = this.peerConnection.createDataChannel('file-transfer', {
            ordered: true,  // Ensure ordered delivery
            maxPacketLifeTime: 10000,  // 10-second retry window
        });

        // Set up data channel event listeners
        this.setUpDataChannelEvents();

        // Handle ICE candidates
        this.peerConnection.onicecandidate = (event: RTCPeerConnectionIceEvent) => {
            if (event.candidate) {
                this.sendSignalingMessage({
                   type: 'ice-candidate',
                   candidate: event.candidate,
                   source_device: this.deviceID,
                   target_device: remoteDeviceID,
                });
            }
        };

        // Create an offer
        const offer = await this.peerConnection.createOffer();
        await this.peerConnection.setLocalDescription(offer);

        // Send the offer to the signaling server
        this.sendSignalingMessage({
            type: 'offer',
            sdp: offer.sdp,
            source_device: this.deviceID,
            target_device: remoteDeviceID,
            session_id: v4(),
        })
    }

    // Handle all signaling messages
    private async handleSignalingMessage(message: any): Promise<void> {
        switch (message.type) {
            case 'offer':
                await this.handleOffer(message);
                break;
            case 'answer':
                await this.handleAnswer(message);
                break;
            case 'ice-candidate':
                await this.handleICECandidate(message);
                break;
            default:
                console.error('Unknown message type:', message.type);
        }
    }

    private async handleOffer(message: any): Promise<void> {

        // As of now we are not handling multiple connections
        // If we are already connected to the device, ignore the new offer
        if (this.clientConnections.has(message.source_device)) {
            console.log('Already connected to this device:', message.source_device);
            return;
        }

        const newClientConnection = new RTCPeerConnection({
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302', },
                { urls: 'stun:stun1.l.google.com:19302', },
            ],
        });

        this.clientConnections.set(message.source_device, {
            pc: newClientConnection,
            dc: null,
            remoteDeviceId: message.source_device,
            sessionId: message.session_id,
            sendDataLock: new AsyncLock(),
        });

        // Set up data channel event listeners
        newClientConnection.ondatachannel = (event) => {
            const datachannel = event.channel;
            this.setUpDataChannelEventsForClients(datachannel, message.source_device);
            const clientConnection = this.clientConnections.get(message.source_device);
            if (clientConnection) {
                clientConnection.dc = datachannel;
            }
            this.clientConnections.set(message.source_device, clientConnection!);
        }

        newClientConnection.onicecandidate = (event) => {
            if (event.candidate) {
                this.sendSignalingMessage({
                    type: 'ice-candidate',
                    candidate: event.candidate,
                    source_device: this.deviceID,
                    target_device: message.source_device,
                });
            }
        }

        // Set the remote description
        await newClientConnection.setRemoteDescription({
            type: 'offer',
            sdp: message.sdp,
        });

        // Create an answer
        const answer = await newClientConnection.createAnswer();
        await newClientConnection.setLocalDescription(answer);

        // Send the answer to the signaling server
        this.sendSignalingMessage({
            type: 'answer',
            sdp: answer.sdp,
            source_device: this.deviceID,
            target_device: message.source_device,
        });
    }

    // Handle an answer from another device
    private async handleAnswer(message: any): Promise<void> {
        if (!this.peerConnection) return;

        await this.peerConnection.setRemoteDescription({
            type: 'answer',
            sdp: message.sdp
        });
    }

    // Handle an ICE candidate from another device
    private async handleICECandidate(message: any): Promise<void> {
        if (!this.peerConnection) return;
        try {
          await this.peerConnection.addIceCandidate(message.candidate);
        } catch (error) {
          console.error('Error setting ICE candidate:', error);
        }
      }

    // Set up event listeners for the data channel
    private setUpDataChannelEventsForClients(datachannel: RTCDataChannel, remoteDeviceID: string) {
        datachannel?.addEventListener('open', () => {
            console.log('Data channel opened for a client');
        });

        datachannel?.addEventListener('close', () => {
            console.log('Data channel closed for a Client');
            this.clientConnections.delete(remoteDeviceID);
        });

        datachannel?.addEventListener('message', async (event) => {
            const data = event.data;
            const message = JSON.parse(data);
            // const safePath = path.resolve(directoryPath);
            // if (!safePath.startsWith(path.resolve('.'))) {
            //     console.error('Invalid path:', directoryPath);
            //     return;
            // }
            const response = {
                requestId: message.requestId,
                action: message.action + 'Response'
              };       
            
            // console.log('Received message:', message);
            switch (message.action) {
                case 'lstFiles':
                    try {
                        const directoryPath = message.path || '.';
                        const files = await fs.promises.readdir(directoryPath)

                        // Get additional file info (optional)
                        const fileStats = await Promise.all(
                            files.map(async (file) => {
                                const filePath = path.join(directoryPath, file)
                                const stats = await fs.promises.stat(filePath)
                                return {
                                    Name: file,
                                    Path: filePath,
                                    isDirectory: stats.isDirectory(),
                                    Size: stats.size,
                                    modifiedTime: stats.mtime
                                }
                            })
                        )

                        this.sendDataToClient({
                            ...response,
                            files: fileStats,
                        }, remoteDeviceID);
                    } catch (error) {
                        console.error('Error listing files:', error)
                        this.sendDataToClient({
                            ...response,
                            action: 'error',
                            error: error,
                        }, remoteDeviceID);
                    }
                    break;
                case 'downloadFile':
                    try {
                        const filePath = message.path;
                        const stats = await fs.promises.stat(filePath);
                        const fileSize = stats.size;
                        const fileName = path.basename(filePath);
                        const CHUNK_SIZE = 16 * 1024; // 16KB chunks
                        
                        // Send start message with metadata
                        this.sendDataToClient({
                        ...response,
                        action: 'fileStart',
                        name: fileName,
                        size: fileSize,
                        totalChunks: Math.ceil(fileSize / CHUNK_SIZE),
                        chunkSize: CHUNK_SIZE,
                        }, remoteDeviceID);
                        
                        // Open file for reading
                        const fileHandle = await fs.promises.open(filePath, 'r');
                        let bytesRead = 0;
                        let chunkIndex = 0;
                        
                        // Read and send chunks
                        while (bytesRead < fileSize) {
                            const buffer = Buffer.alloc(CHUNK_SIZE);
                            const { bytesRead: read } = await fileHandle.read(
                                buffer, 0, CHUNK_SIZE, bytesRead
                            );
                            
                            if (read === 0) break;
                            
                            // Send chunk
                            await this.sendDataToClient({
                                ...response,
                                action: 'fileChunk',
                                chunkIndex: chunkIndex++,
                                chunkSize: CHUNK_SIZE,
                                data: buffer.slice(0, read).toString('base64')
                            }, remoteDeviceID);
                            
                            bytesRead += read;
                            
                        }
                        
                        // Send end message
                        this.sendDataToClient({
                        ...response,
                        action: 'fileEnd'
                        }, remoteDeviceID);
                        
                        await fileHandle.close();
                    } catch (error: any){
                        console.error('Error downloading file:', error);
                        this.sendDataToClient({
                        ...response,
                        action: 'error',
                        error: error.message
                        }, remoteDeviceID);
                    }
                    break;
                case 'uploadFileStart':
                    try {
                        const newRequestId = this.generateRequestId();
                        const name = message.name;
                        const size = message.size;
                        const totalChunks = message.totalChunks;
                        const filePath = path.join(message.path, name);
                
                        // Check if the path exists
                        const fileDir = path.dirname(filePath);
                        if (!fs.existsSync(fileDir)) {
                            throw new Error('Directory does not exist');
                        }
                
                        // Create the file and open a file handle
                        const fileHandle = await fs.promises.open(filePath, 'w');
                        
                        this.activeTransfers.set(newRequestId, {
                            name,
                            size,
                            totalChunks,
                            receivedChunks: 0,
                            fileHandle,
                            filePath,
                        });
                        
                        this.sendDataToClient({
                            ...response,
                            success: true,
                            newRequestId,
                        }, remoteDeviceID);
                    } catch (error: any) {
                        console.error('Error starting upload:', error);
                        this.sendDataToClient({
                            ...response,
                            action: 'error',
                            error: `Failed to start upload: ${error.message}`,
                        }, remoteDeviceID);
                    }
                    break;            
                case 'uploadFileChunk':
                    try {
                        const newRequestId = message.requestId;
                        const chunkIndex = message.chunkIndex;
                        const data = message.data;
                        const buffer = Buffer.from(data, 'base64');
                        const transfer = this.activeTransfers.get(newRequestId);
                        
                        if (transfer && transfer.fileHandle) {
                            // Write the chunk directly to disk at the appropriate position
                            const position = chunkIndex * (message.chunkSize || 16 * 1024); // Use chunk size from message or default
                            await transfer.fileHandle.write(buffer, 0, buffer.length, position);
                            transfer.receivedChunks++;
                            
                            // Log progress periodically for large files (e.g., every 100 chunks)
                            if (transfer.receivedChunks % 100 === 0 || transfer.receivedChunks === transfer.totalChunks) {
                                console.log(`File upload progress: ${transfer.receivedChunks}/${transfer.totalChunks} chunks`);
                            }
                        } else {
                            console.error('No active transfer found for request ID:', newRequestId);
                        }
                    } catch (error: any) {
                        console.error('Error uploading file chunk:', error);
                        this.sendDataToClient({
                            ...response,
                            action: 'error',
                            error: `Chunk upload failed: ${error.message}`,
                        }, remoteDeviceID);
                    }
                    break;         
                case 'uploadFileEnd':
                    try {
                        const newRequestId = message.requestId;
                        const transfer = this.activeTransfers.get(newRequestId);
                        
                        if (transfer) {
                            // Close the file handle
                            if (transfer.fileHandle) {
                                await transfer.fileHandle.close();
                            }
                            
                            // Verify file size matches expected size
                            const stats = await fs.promises.stat(transfer.filePath);
                            
                            if (stats.size === transfer.size) {
                                console.log('File upload complete:', transfer.filePath);
                                this.sendDataToClient({
                                    ...response,
                                    success: true,
                                }, remoteDeviceID);
                            } else {
                                console.error(`File size mismatch: expected ${transfer.size}, got ${stats.size}`);
                                this.sendDataToClient({
                                    ...response,
                                    action: 'error',
                                    error: `File size mismatch: expected ${transfer.size}, got ${stats.size}`,
                                }, remoteDeviceID);
                            }
                            
                            // Clean up the active transfer
                            this.activeTransfers.delete(newRequestId);
                        } else {
                            this.sendDataToClient({
                                ...response,
                                action: 'error',
                                error: 'No active transfer found',
                            }, remoteDeviceID);
                        }
                    } catch (error: any) {
                        console.error('Error completing upload:', error);
                        this.sendDataToClient({
                            ...response,
                            action: 'error',
                            error: error.message,
                        }, remoteDeviceID);
                    }
                    break;
                case 'deleteFile':
                    try {
                        const filePath = message.path;
                        await fs.promises.unlink(filePath);
                        this.sendDataToClient({
                            ...response,
                            success: true,
                        }, remoteDeviceID);
                    } catch (error: any) {
                        console.error('Error deleting file:', error);
                        this.sendDataToClient({
                            ...response,
                            action: 'error',
                            error: error.message,
                        }, remoteDeviceID);
                    }
                    break;
                default:
                    console.error('Unknown action:', message.action);
                    break;
            }
            return;
        });
    }

    // Generate request ID for file transfer
    private generateRequestId(): string {
        return v4();
    }

    // Set up event listeners for the data channel
    private setUpDataChannelEvents() {
        this.datachannel?.addEventListener('open', () => {
            console.log('Data channel opened');
            if (this.onConnectedCallback) {
                this.onConnectedCallback();
            }
        });

        this.datachannel?.addEventListener('close', () => {
            console.log('Data channel closed');
            if (this.onDisconnectedCallback) {
                this.onDisconnectedCallback();
            }
        });

        this.datachannel?.addEventListener('message', async (event) => {
            const data = event.data;
            if (this.onDataCallback) {
                this.onDataCallback(data);
            } else {
                console.log('Received message:', data);
            }
        });
    }

    // Send a message to the remote device
    private sendSignalingMessage(message: any) {
        this.ws?.send(JSON.stringify(message));
    }

    // Send data to the client device
    private async sendDataToClient(data: any, remoteDeviceID: string) {
        const clientConnection = this.clientConnections.get(remoteDeviceID);
        await this.sendDataLock.acquire('sendLock', async () => {
            if (!clientConnection || !clientConnection.dc) {
                console.error('No connection found for device:', remoteDeviceID);
                return;
            }

            while(clientConnection.dc.bufferedAmount > MAX_BUFFER) {
                await new Promise(resolve => setTimeout(resolve, 10));
            }

            if (clientConnection && clientConnection.dc) {
                clientConnection.dc.send(JSON.stringify(data));
            } else {
                console.error('No active connection to the specified device:', remoteDeviceID);
            }
        });
    }

    async sendData(data: any): Promise<void> {
        await this.sendDataLock.acquire('sendLock', async () => {
            if (!this.datachannel || this.datachannel.readyState !== 'open') {
                console.error('Data channel not open');
                return;
            }
    
            // Wait for bufferedAmount to go under threshold
            while(this.datachannel.bufferedAmount > MAX_BUFFER) {
                await new Promise(resolve => setTimeout(resolve, 100));
            }
    
            if (typeof data === 'object') {
                this.datachannel.send(JSON.stringify(data));
            } else {
                this.datachannel.send(data);
            }
        });
    }

    // Register callback for when data is received
    onData(callback: (data: any) => void): void {
        this.onDataCallback = callback;
    }

    // Register callback for when connected
    onConnected(callback: () => void): void {
        this.onConnectedCallback = callback;
    }

    // Register callback for when disconnected
    onDisconnected(callback: () => void): void {
        this.onDisconnectedCallback = callback;
    }

    // Close the connection
    close(): void {
        if (this.datachannel) {
            this.sendData({ action: 'close' });
            this.datachannel.close();
            this.datachannel = null;
        }

        if (this.peerConnection) {
            this.peerConnection.close();
            this.peerConnection = null;
        }
    }
}    