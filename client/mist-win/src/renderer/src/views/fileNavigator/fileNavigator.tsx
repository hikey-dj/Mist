import TitleBar from "@renderer/components/TitleBar"
import FileIcon from "@renderer/assets/fileIcon.svg"
import FolderIcon from "@renderer/assets/folderIcon.svg"
import DisconnectIcon from "@renderer/assets/disconnect.svg"
import UploadIcon from "@renderer/assets/upload.svg"
import LeftArrow from "@renderer/assets/leftArrow.svg"
import Loading from "@renderer/assets/Loading.svg"

import ContextMenu from "@renderer/components/ContextMenu"
import useContextMenu from "@renderer/hooks/useConetextMenu"
import { useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";

interface FileNavProps {
    _user: User | null;
    targetDevice: Device | null;
}

const demoFiles : Files[] = [
    {Name: "File 1", Size: 1024, isDirectory: false, modifiedTime: "2021-09-10", Path: "C:/Users/user/file1.txt"},
    {Name: "File 2", Size: 2048, isDirectory: false, modifiedTime: "2021-09-11", Path: "C:/Users/user/file2.txt"},  
    {Name: "File 3", Size: 4096, isDirectory: false, modifiedTime: "2021-09-12", Path: "C:/Users/user/file3.txt"},
    {Name: "File 4", Size: 8192, isDirectory: true, modifiedTime: "2021-09-13", Path: "C:/Users/user/file4.txt"},
    {Name: "File 5", Size: 1024, isDirectory: false, modifiedTime: "2021-09-10", Path: "C:/Users/user/file5.txt"},
];

function FileNav({targetDevice}: FileNavProps) {
    const [files, setFiles] = useState<Files[]>(demoFiles);
    const [stackPath, setStackPath] = useState<string[]>(['C:\\Users']);
    const [targetPath, setTargetPath] = useState<string>('C:\\Users');
    const [search, setSearch] = useState<string>('');
    const [loading, setLoading] = useState<boolean>(true);

    useEffect(() => {
        console.log("Stack Paths", stackPath);
        startingFiles(targetPath);
    }, [targetPath]);

    const navigate = useNavigate();

    const startingFiles = async (targetPath: string): Promise<void> => {
        console.log("Fetching files...", targetPath);
        const loadingTimeOut = setTimeout(() => {
            setLoading(true);
        }, 300);
        try {
            const files = await window.api.fileSystem.listFiles(targetPath);
            console.log("Files fetched: ", files);
    
            // Compute parent path if any
            const parentPath = targetPath.split('\\').slice(0, -1).join('\\');
            if (parentPath) {
                const parentDir: Files = {Name: "..", Size: 0, isDirectory: true, modifiedTime: '', Path: parentPath};
                files.unshift(parentDir);
            }
    
            // Update the stack: if navigating forward, push new targetPath
            setStackPath(prev => {
                // If the targetPath is different than the last entry, add it
                if (prev[prev.length - 1] !== targetPath) {
                    return [...prev, targetPath];
                }
                return prev;
            });
            setFiles(files);
        } catch (error) {
            console.error('Error fetching files:', error);
        }
        // Clear the loading timeout
        clearTimeout(loadingTimeOut);
        setLoading(false);
    };
    
    const handleBack = () => {
        // Do nothing if already at root or loading
        if (stackPath.length <= 1 || loading) return;
    
        // Store the current stack as oldStack
        const oldStack = [...stackPath];
        const newStack = oldStack.slice(0, oldStack.length - 1);
        const prevPath = newStack[newStack.length - 1];
    
        // Update state with the new stack and previous path
        setStackPath(newStack);
        startingFiles(prevPath).catch((_error) => {
            // If an error occurs, revert to the snapshot
            setStackPath(oldStack);
            setLoading(false);
        });
    };

    const handleDisconnect = () => {
        console.log("Disconnecting from device...");
        // Close the peer connection
        window.api.webrtc.closePeerConnection();
        navigate('/dashboard');
    }

    const handleUpload = () => {
        console.log("Upload file selector opening...");
        // Open file selector dialog
        window.api.fileSystem.uploadFile(targetPath).then((res) => {
            if (res) {
                alert(`File uploaded to ${res}`);
                handleRefresh();
            } else {
                alert("File upload failed");
                console.log("File upload failed");
            }
        }).catch((error) => {
            alert(`Error uploading file: ${error}`);
            console.log(`Error uploading file: ${error}`);
        });
    }

    const handleRefresh = async () => {
        console.log("Fetching files...", targetPath);
        const loadingTimeOut = setTimeout(() => {
            setLoading(true);
        }, 300);
        try {
            const files = await window.api.fileSystem.listFiles(targetPath);
            console.log("Files fetched: ", files);
    
            // Compute parent path if any
            const parentPath = targetPath.split('\\').slice(0, -1).join('\\');
            if (parentPath) {
                const parentDir: Files = {Name: "..", Size: 0, isDirectory: true, modifiedTime: '', Path: parentPath};
                files.unshift(parentDir);
            }

            setFiles(files);
        } catch (error) {
            console.error('Error fetching files:', error);
        }
        // Clear the loading timeout
        clearTimeout(loadingTimeOut);
        setLoading(false);        
    }

    return (
        <div className="flex flex-col h-full items-center justify-center">
            {loading ?
                <div className = "fixed top-0 left-0 w-full h-full bg-gray-700/50 z-50 flex items-center justify-center">
                    <div className="fixed top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2">
                        <img className="w-20 h-20" src={Loading} alt="Loading..." />
                    </div>
                </div>
                : null
            }
            <TitleBar />
            <div className="content mt-20 w-[70%] mx-auto flex flex-col gap-8 items-center justify-center">
                {/*The connected device name with disconnect button*/}
                <div className="flex gap-2 w-full items-center">
                    <h1 className="text-2xl font-bold">{targetDevice ? targetDevice.Name : 'Demo device'}</h1>
                    <img
                     className="cursor-pointer w-6 h-6"
                     onClick={handleDisconnect}
                     src={DisconnectIcon}
                    />
                </div>
                {/*The file navigator*/}
                <div className="flex flex-col gap-8 w-full">
                    {/* Folder details */}
                    <div className="flex justify-between items-center w-full">
                        <div className="flex items-center gap-1">
                            <img className="cursor-pointer w-6 h-6" src={LeftArrow} alt="Back" onClick={handleBack} />
                            <h2 className="text-xl font-bold">{stackPath[stackPath.length - 1].split('\\').pop()}</h2>
                        </div>
                        <div className="filters flex items-center gap-4">
                            <div>
                                <input type="text" className="w-full px-2 py-1 border border-gray-900 rounded" placeholder="Search for files" 
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                />
                            </div>
                            <div>
                                <img 
                                    className="cursor-pointer w-6 h-6"
                                    onClick={handleUpload}
                                    src = {UploadIcon}
                                />
                            </div>
                        </div>
                    </div>
                    {/* File list */}
                    <div className="flex flex-col gap-4 w-full pl-4">
                        {files.map((file) => {
                                if(!search || file.Name.toLowerCase().includes(search.toLowerCase())) {
                                    return (
                                        <FileTile 
                                            key={file.Path} 
                                            file={file} 
                                            setTargetPath={setTargetPath}
                                            setLoading = {setLoading}
                                            refresh = {handleRefresh}
                                        />
                                    )
                                }
                                return;
                            }  
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}

function FileTile({ file, setTargetPath, setLoading, refresh }: { file: Files; setTargetPath: (path: string) => void, setLoading: (loading: boolean) => void , refresh: () => void }) {

    const { menuVisible, menuPosition, menuItems, showMenu, hideMenu } = useContextMenu();

    const handleContextMenu = (event) => {
        showMenu(event, [
            { label: 'Download', onClick: () => {
                    console.log(`Downloading ${file.Name}`);
                    window.api.fileSystem.downloadFile(file.Path).then((res) => {
                        if (res) {
                            alert(`File downloaded to ${res}`);
                        } else {
                            alert("File download failed");
                            console.log("File download failed");
                        }
                    }).catch((error) => {
                        alert(`Error downloading file: ${error}`);
                        console.log(`Error downloading file: ${error}`);
                    });
                }
            },
            { label: 'Delete', onClick: () => {
                    console.log(`Deleting ${file.Name}`);
                    setLoading(true);
                    window.api.fileSystem.deleteFile(file.Path).then((res) => {
                        if(res) {
                            alert(`File deleted`);
                            refresh();
                        } else {
                            alert("File deletion failed");
                            console.log("File deletion failed");
                        }
                    })
                }
            },
        ]);
    };

    const handleClick = () => {
        if (file.isDirectory) {
            setTargetPath(file.Path);
        } else {

        }
    }

    return (
        <div>
            <div key={file.Path} 
                className="file hover:bg-slate-900/80 p-4 rounded-lg flex justify-between items-center"
                onClick={handleClick}
                onContextMenu={(event) => {!file.isDirectory ? handleContextMenu(event) : null}}
                style={{ cursor: file.isDirectory ? 'pointer' : 'default' }} 
            >
                    <div className="flex items-center gap-4 max-w-[70%] overflow-hidden text-ellipsis whitespace-nowrap">
                        <img src={file.isDirectory ? FolderIcon : FileIcon} alt="File" className="w-6 h-6" />
                        <span>{file.Name}</span>
                    </div>
                    <div className="flex items-center gap-4">
                        {!file.isDirectory ? <span>{Math.ceil(file.Size/1000)} KB</span>: null }
                        <span>{file.modifiedDate}</span>
                    </div>
            </div>

            {
                menuVisible && (
                    <ContextMenu
                        items={menuItems}
                        position={menuPosition}
                        onClose={hideMenu}
                    />
                )
            }
        </div>  
    )
}



export default FileNav;