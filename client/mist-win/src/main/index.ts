import { app, shell, BrowserWindow, ipcMain, dialog, Tray, Menu  } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { exec } from 'child_process'
import { createServer } from 'http'
import icon from '../../resources/icon.png';
import { WebRTCManager } from './webrtc/webRTCManager'
import fs from 'fs'
import path from 'path'

interface PendingRequest {
  resolve: (value: any) => void;
  reject: (reason?: any) => void;
  timeout: NodeJS.Timeout;
}

interface FileTransfer {
  name: string;
  size: number;
  receivedChunks: number;
  totalChunks: number;
  chunks: Map<number, Buffer>;
  filePath: string;
}

// Map to store active file transfers
const activeTransfers = new Map<string, FileTransfer>();
// Map to store pending requests
const pendingRequests = new Map<string, PendingRequest>();
const REQUEST_TIMEOUT = 30000; // 30 seconds

// Persistent session storage for chromium
const customUserData = process.env.ELECTRON_STORE_PATH || path.join(app.getPath('appData'), 'mist-instance2');
app.setPath('userData', customUserData);
console.log('Custom userData:', app.getPath('userData'));

// Use electron-store instead of localStorage
let store: any;

let stateReady = false;
let accessToken = '';
let refreshToken = '';
let deviceID = '';
let email = '';
let userName = '';
let lastName = '';
let defaultDownloadPath = app.getPath('downloads');

(async () => {
  try {
    console.log('Initializing electron-store...');
    const StoreModule = await import('electron-store');
    console.log('ELECTRON_STORE_PATH:', process.env.ELECTRON_STORE_PATH);
    console.log('app.getPath("userData"):', app.getPath('userData'));
    store = new StoreModule.default({
      cwd: process.env.ELECTRON_STORE_PATH || app.getPath('userData'),
      name: process.env.STORE_NAME || 'config'
    });

    // Retrieve tokens (and so on)
    deviceID = store.get('device_id') || '';
    email = store.get('email') || '';
    userName = store.get('user_name', userName) || '';
    lastName = store.get('last_name', lastName) || '';
    await refreshTokens();    
    stateReady = true;
    if (deviceID) {
      setupWebRTCHandlers();
    }
  } catch (error) {
    console.error('Error initializing store:', error);
  }
})();

// Set the app user model ID for Windows
let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let authServer: any = null
let authServerPort = null
let webRTCManager: WebRTCManager | null = null

// REMOVE BEFORE DEPLOYMENT
app.commandLine.appendSwitch('ignore-certificate-errors');

// Set up local server for OAuth callback
function startAuthServer() {
  // Create HTTP server
  authServer = createServer((req, res) => {
    req.url = req.url || ''
    const url = new URL(req.url, `http://${req.headers.host}`)
    
    // Extract tokens from query parameters
    accessToken = url.searchParams.get('access_token') || ''
    refreshToken = url.searchParams.get('refresh_token') || ''
    deviceID = url.searchParams.get('uid') || ''
    email = url.searchParams.get('email') || ''
    userName = url.searchParams.get('user_name')  || ''
    lastName = url.searchParams.get('last_name') || ''
    // Extract error message if present
    const error = url.searchParams.get('error')


    // Store tokens in local storage
    if (accessToken && refreshToken) {
      store?.set('access_token', accessToken)
      store?.set('refresh_token', refreshToken)
      store?.set('device_id', deviceID)
      store?.set('email', email)
      store?.set('user_name', userName)
      store?.set('last_name', lastName)
      console.log('Tokens stored successfully')
    }

    // Connect to WebRTC signaling server
    setupWebRTCHandlers()

    // Send data to renderer process
    if (mainWindow) {
      if (error) {
        console.error('Received auth error:', error)
        mainWindow.webContents.send('auth-error', error)
      } else if (accessToken && refreshToken) {
        let obj = JSON.stringify({
          accessToken,
          refreshToken,
          deviceID,
          email,
          userName,
          lastName,
        })
        mainWindow.webContents.send('auth-success', obj);
      }
    }    
    
    // Set CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Content-Type', 'text/html')
    
    // Send success page to browser
    res.writeHead(200)
    res.end(`
      <html>
        <head>
          <title>Authentication Successful</title>
          <style>
            body { font-family: system-ui; text-align: center; padding: 40px; }
            h1 { color: #4CAF50; }
          </style>
        </head>
        <body>
          <h1>Authentication Successful!</h1>
          <p>You can close this window and return to the app.</p>
          <script>window.close();</script>
        </body>
      </html>
    `)
  })
  
  // Listen on a random port
  authServer.listen(0, '127.0.0.1', () => {
    authServerPort = authServer.address().port
    console.log(`Auth server listening on port ${authServerPort}`)    
  })
}

// Setup WebRTC handlers here
function setupWebRTCHandlers() {
  if(deviceID) {
    if(!webRTCManager) {
      webRTCManager = new WebRTCManager('wss://mist-server.onrender.com', deviceID)
      webRTCManager.connectToSignalingServer(accessToken)
        .then(() => {
          console.log('WebRTC connected')
        }).catch((error) => {
          console.error('WebRTC connection error:', error)
        });
    }

    webRTCManager.onConnected(() => {
      console.log('WebRTC connected')
    });
    
    webRTCManager.onDisconnected(() => {
      console.log('WebRTC disconnected')
    });

    // Modify the data handler
    webRTCManager?.onData((message: string) => {
      try {
        const data = JSON.parse(message);
        if (!data.requestId) return;
        
        const request = pendingRequests.get(data.requestId);
        if (!request) return;
        
        // Handle file transfer protocol
        if (data.action === 'fileStart') {
          // Initialize file transfer
          const transfer: FileTransfer = {
            name: data.name,
            size: data.size,
            receivedChunks: 0,
            totalChunks: data.totalChunks,
            chunks: new Map(),
            filePath: path.join(defaultDownloadPath, data.name)
          };
          activeTransfers.set(data.requestId, transfer);
          
          // Send progress to UI if needed
          mainWindow?.webContents.send('transfer-progress', {
            requestId: data.requestId,
            fileName: data.name,
            progress: 0,
            total: data.totalChunks
          });
          
        } else if (data.action === 'fileChunk') {
          const transfer = activeTransfers.get(data.requestId);
          if (!transfer) return;
          
          // Store chunk
          transfer.chunks.set(data.chunkIndex, Buffer.from(data.data, 'base64'));
          transfer.receivedChunks++;

          // Reset timeout
          const request = pendingRequests.get(data.requestId);
          if (request) {
            clearTimeout(request.timeout);
            request.timeout = setTimeout(() => {
              activeTransfers.delete(data.requestId);
              pendingRequests.delete(data.requestId);
              request.reject(new Error('Request timed out'));
            }, REQUEST_TIMEOUT);
          }
          
          // Update progress
          mainWindow?.webContents.send('transfer-progress', {
            requestId: data.requestId,
            fileName: transfer.name,
            progress: transfer.receivedChunks,
            total: transfer.totalChunks
          });
          
        } else if (data.action === 'fileEnd') {
          const transfer = activeTransfers.get(data.requestId);
          if (!transfer) return;
          
          // Assemble chunks in order
          const fileData = Buffer.concat(
            Array.from({ length: transfer.totalChunks }, (_, i) => 
              transfer.chunks.get(i) || Buffer.alloc(0)
            )
          );
          
          // Write to file
          fs.writeFileSync(transfer.filePath, fileData);
          
          // Clean up and resolve promise
          activeTransfers.delete(data.requestId);
          pendingRequests.delete(data.requestId);
          request.resolve({ path: transfer.filePath });
          
        } else if (data.action === 'error') {
          // Clean up and reject promise
          activeTransfers.delete(data.requestId);
          pendingRequests.delete(data.requestId);
          request.reject(new Error(data.error));
          
        } else if (data.action.endsWith('Response')) {
          // For non-file transfer responses (like directory listing)
          pendingRequests.delete(data.requestId);
          request.resolve(data);
        }
        
      } catch (error) {
        console.error('Error handling response:', error);
      }
    });
        
  } else {
    console.error('Device ID not available')
  }
}

function createPeerConnection(deviceID: string) {
  return new Promise((resolve, reject) => {
    if (webRTCManager) {
      webRTCManager.createPeerConnection(deviceID)
        .then(() => {
          console.log('Peer connection created')
        })
        .catch((error) => {
          console.error('Error creating peer connection:', error)
          reject(error)
        })
      webRTCManager.onConnected(() => {
        console.log('WebRTC connected with peer')
        resolve(true)
      });
    } else {
      console.error('WebRTC manager not initialized')
      reject(new Error('WebRTC manager not initialized'))
    }
  });
}

async function refreshTokens() {
  refreshToken = store.get('refresh_token') || '';
  try {
    const newTokens: any = await refreshAccessToken(refreshToken);
    if (newTokens.error || newTokens.status === 401) {
      accessToken = '';
      refreshToken = '';
      store.set('access_token', '');
      store.set('refresh_token', '');
      throw new Error('Login required');
    } else {
      accessToken = newTokens.access_token;
      // Optionally persist refresh token if it is updated
      store.set('access_token', accessToken);
    }
    return accessToken;
  } catch (error) {
    console.error('Error refreshing tokens:', error);
    throw error;
  }
}

async function refreshAccessToken(refreshToken: string) {
  try{
    const response = await fetch('https://mist-server.onrender.com/auth/refresh', {
      method: 'POST',
      headers: {
      'Content-Type': 'application/json',
      'X-Device-ID': deviceID,
      },
      credentials: 'include',
      body: JSON.stringify({ refresh_token: refreshToken }),
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error refreshing access token');
    throw error;
  }
}

function generateRequestId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

function uploadFile(localFilePath: string, remoteFilePath: string) {
  const requestId = generateRequestId();

  // Read file data
  const fileData = fs.readFileSync(localFilePath);
  const fileSize = fs.statSync(localFilePath).size;

  const chunkSize = 16384; // 16 KB
  const totalChunks = Math.ceil(fileSize / chunkSize);
  const fileName = path.basename(localFilePath);
  const fileChunks: Buffer[] = [];
  
  // Split file into chunks
  for (let i = 0; i < totalChunks; i++) {
    const start = i * chunkSize;
    const end = Math.min(start + chunkSize, fileSize);
    const chunk = fileData.slice(start, end);
    fileChunks.push(chunk);
  }

  console.log(`Uploading file: ${fileName}, Size: ${fileSize} bytes, Total Chunks: ${totalChunks}`);
  console.log(`File chunks: ${fileChunks.length}`);

  // Send the file start message and obtain the upload Request ID
  webRTCManager?.sendData(JSON.stringify({
    action: 'uploadFileStart',
    name: fileName,
    size: fileSize,
    totalChunks,
    path: remoteFilePath,
    requestId
  }));

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pendingRequests.delete(requestId);
      reject(new Error('Request timed out'));
    }, REQUEST_TIMEOUT);

    pendingRequests.set(requestId, {
      resolve: (data) => {
        clearTimeout(timeout);
        const nextRequestId = data.newRequestId;
        uploadChunks(nextRequestId, fileChunks)
          .then((filePath) => {
            resolve(filePath);
          }
          ).catch((error) => {
            reject(error);
          });
      },
      reject: (error) => {
        clearTimeout(timeout);
        reject(error);
      },
      timeout
    });
  });
}

async function uploadChunks(requestId: string, fileChunks: Buffer[]) {

  for(let i = 0; i < fileChunks.length; i++) {
    const chunk = fileChunks[i];
    await webRTCManager?.sendData(JSON.stringify({
      action: 'uploadFileChunk',
      chunkIndex: i,
      data: chunk.toString('base64'),
      requestId
    }));
  }

  // Send the file end message
  await webRTCManager?.sendData(JSON.stringify({
    action: 'uploadFileEnd',
    requestId
  }));

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      activeTransfers.delete(requestId);
      pendingRequests.delete(requestId);
      reject(new Error('Request timed out'));
    }, REQUEST_TIMEOUT);

    pendingRequests.set(requestId, {
      resolve: (data) => {
        clearTimeout(timeout);
        resolve(data.path || data);
      },
      reject: (error) => {
        clearTimeout(timeout);
        activeTransfers.delete(requestId);
        reject(error);
      },
      timeout
    });
  });
};

ipcMain.handle('get-all-states', async () => {
  console.log('Getting all states...');
  while(!stateReady){
    await new Promise((resolve,_) => {
      setTimeout(resolve, 500);
    })
  }
  const allStates = {
    accessToken,
    refreshToken,
    deviceID,
    email,
    userName,
    lastName,
    defaultDownloadPath
  };

  console.log(allStates);
  if(!accessToken || !refreshToken) {
    return null;
  }

  return allStates;
});

ipcMain.handle('delete-device-data', async () => {
  console.log('Deleting device data...');
  accessToken = '';
  refreshToken = '';
  deviceID = '';
  email = '';
  userName = '';
  lastName = '';

  store.set('access_token', '');
  store.set('refresh_token', '');
  store.set('device_id', '');
  store.set('email', '');
  store.set('user_name', '');
  store.set('last_name', '');

  if (webRTCManager) {
    webRTCManager.close();
    webRTCManager = null;
  }

  return true;
});

ipcMain.handle('logout', async () => {  
  console.log('Logging out...');
  accessToken = '';
  refreshToken = '';

  store.set('access_token', '');
  store.set('refresh_token', '');

  if (webRTCManager) {
    webRTCManager.close();
    webRTCManager = null;
  }

  return true;
});

// Add an IPC handler to send the auth port when requested
ipcMain.handle('get-auth-port', async (_event) => {
  return authServerPort;
});

ipcMain.handle('refresh-tokens', async () => {
  console.log('Refreshing tokens...');
  refreshToken = store.get('refresh_token') || '';
  if (refreshToken) {
    try {
      accessToken = await refreshTokens();
      return { success: true, accessToken };
    } catch (error: any) {
      console.error('Error refreshing tokens:', error);
      return { success: false, error: error.message || 'Login required' };
    }
  } else {
    console.error('No refresh token available');
    return { success: false, error: 'Login required' };
  }
});

ipcMain.handle('fetch-files', async (_event, directoryPath: string) => {
  const requestId = generateRequestId();
  webRTCManager?.sendData(JSON.stringify({
    action: 'lstFiles',
    path: directoryPath,
    requestId
  }));

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pendingRequests.delete(requestId);
      reject(new Error('Request timed out'));
    }, REQUEST_TIMEOUT);

    pendingRequests.set(requestId, {
      resolve: (data) => {
        data.files.forEach(element => {
          const dateObject = new Date(element.modifiedTime)
          element.modifiedTime = dateObject.toLocaleString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
          element.modifiedDate = dateObject.toLocaleDateString('en-US', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          })
        })        
        clearTimeout(timeout);
        resolve(data.files);
      },
      reject: (error) => {
        clearTimeout(timeout);
        reject(error);
      },
      timeout
    });
  });
});

// Handle file download
ipcMain.handle('download-file', async (_event, filePath: string) => {
  const requestId = generateRequestId();
  
  webRTCManager?.sendData(JSON.stringify({
    action: 'downloadFile',
    path: filePath,
    requestId
  }));

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      activeTransfers.delete(requestId);
      pendingRequests.delete(requestId);
      reject(new Error('Request timed out'));
    }, REQUEST_TIMEOUT);

    pendingRequests.set(requestId, {
      resolve: (data) => {
        clearTimeout(timeout);
        resolve(data.path || data);
      },
      reject: (error) => {
        clearTimeout(timeout);
        activeTransfers.delete(requestId);
        reject(error);
      },
      timeout
    });
  });
});

// Handle file upload
ipcMain.handle('upload-file', async (_event, remoteFilePath: string) => {
  // File selection logic
  try {
    // Open file dialog
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      title: 'Select a file to upload',
    });

    if (result.canceled || result.filePaths.length === 0) {
      return { success: false, message: 'No file selected' };
    }

    const filePath = result.filePaths[0];
    
    return uploadFile(filePath, remoteFilePath);

  } catch (error: any) {
    console.error('Error during file selection/upload:', error);
    return { success: false, message: error.message };
  }
});

// Handle file deletion
ipcMain.handle('delete-file', async (_event, filePath: string) => {
  const requestId = generateRequestId();

  webRTCManager?.sendData(JSON.stringify({
    action: 'deleteFile',
    path: filePath,
    requestId
  }));

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      activeTransfers.delete(requestId);
      pendingRequests.delete(requestId);
      reject(new Error('Request timed out'));
    }, REQUEST_TIMEOUT);

    pendingRequests.set(requestId, {
      resolve: (data) => {
        clearTimeout(timeout);
        resolve(data.success);
      },
      reject: (error) => {
        clearTimeout(timeout);
        activeTransfers.delete(requestId);
        reject(error);
      },
      timeout
    });
  });
});

// Handle peer connection creation
ipcMain.handle('create-peer-connection', (_event, deviceID: string) => {
  return createPeerConnection(deviceID);
})

// Close peer connection
ipcMain.handle('close-peer-connection', (_event) => {
  try{
    if (webRTCManager) {
      webRTCManager.close()
      console.log('Peer connection closed')
      return true;
    } else {
      console.error('WebRTC manager not initialized')
      return false;
    }
  } catch (error) {
    console.error('Error closing peer connection:', error)
    return false;
  }
})

// Handle external URL opening
ipcMain.handle('open-external-url', async (_event, url: string) => {
  try {
    await shell.openExternal(url)
    return true
  } catch (error) {
    console.error('Failed to open URL:', error)
    return false
  }
})

function createWindow(): void {
  // Create the browser window.
  mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    icon: join(__dirname, '../../resources/icon.png'),
    title: 'Mist',
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      // CHANGE BEFORE DEPLOYMENT
      webSecurity: false,
      allowRunningInsecureContent: true, // Only use during development!
    }
  })

  ipcMain.on('test-connection', (event) => {
    exec('curl -v https://mist-server.onrender.com', (error, stdout, stderr) => {
      console.log('stdout:', stdout);
      console.log('stderr:', stderr);
      if (error) {
        console.error('error:', error);
      }
      event.reply('connection-result', { stdout, stderr, error });
    });
  });

  // mainWindow.webContents.session.clearCache();

  mainWindow.on('ready-to-show', () => {
    mainWindow && mainWindow.show()
    // Start auth server after window is ready
    startAuthServer()
  })

  mainWindow.on('close', (event) => {
    event.preventDefault();
    mainWindow?.hide();
  });  

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Refresh tokens
  if (refreshToken) {
    refreshAccessToken(refreshToken)
      .then((newTokens: any) => {
        accessToken = newTokens.access_token
        refreshToken = newTokens.refresh_token
        store.set('access_token', accessToken)
        store.set('refresh_token', refreshToken)
      })
      .catch((error) => {
        console.error('Error refreshing tokens:', error)
      })
  }

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // IPC test
  ipcMain.on('ping', () => console.log('pong'))

  createWindow()

  // Create tray icon
  tray = new Tray(path.join(__dirname, '../../resources/icon.png'))

  const contextMenu = Menu.buildFromTemplate([
    { label: 'Show App', click: () => mainWindow?.show() },
    { label: 'Quit', click: () => {
        tray?.destroy();
        app.quit();
        // Exit process
        process.exit(0);
      }
    }
  ]);
  
  tray.setToolTip('Mist');
  tray.setContextMenu(contextMenu);

  // Optional: show app when clicking tray icon
  tray.on('click', () => {
    mainWindow?.isVisible() ? mainWindow.hide() : mainWindow?.show();
  });  

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Hide when all windows are closed, except on macOS
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    // Clean up auth server if it exists
    if (authServer) {
      authServer.close()
    }
    app.dock?.hide()
  }
})

// Listen for quit events and run clean-up logic
app.on('before-quit', async (_event) => {
  console.log('Application is about to quit, cleaning up...');
  
  // If you have a running authServer, close it
  if (authServer) {
    authServer.close(() => {
      console.log('Auth server closed.');
    });
  }
  
  // Clean up any active WebRTC connections
  if (webRTCManager) {
    webRTCManager.close();
    webRTCManager = null;
  }
  
  // Add any additional cleanup logic here (e.g., closing database connections)
  
  // Improvements:
  // If asynchronous cleanup is required, call event.preventDefault() and then call app.quit()
  // after completing cleanup.
});

// Optionally handle termination signals for graceful shutdown
process.on('SIGTERM', () => {
  console.log('\n\n\nSIGTERM received, exiting gracefully.');
  app.quit();
});

process.on('SIGINT', () => {
  console.log('\n\n\nSIGINT received, exiting gracefully.');
  app.quit();
});
