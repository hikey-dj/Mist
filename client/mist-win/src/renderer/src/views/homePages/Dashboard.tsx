import { useState, useEffect } from "react";
import TitleBar from "@renderer/components/TitleBar"
import DesktopSVG from "@renderer/assets/Desktop.svg";
import ConnectSVG from "@renderer/assets/Connect.svg";
import Refresh from "@renderer/assets/refresh.svg";
import { useNavigate } from "react-router-dom";

interface DashboardProps{
    user: User | null;
    setTargetDevice: React.Dispatch<React.SetStateAction<Device | null>>;
}

function Dashboard({user, setTargetDevice}: DashboardProps) {
    const [devices, setDevices] = useState<Device[]>([]);
    const navigate = useNavigate();
    
    useEffect(()=>{
        const interval = setInterval(() => fetchDevices(), 1000 * 60);
        return () => clearInterval(interval);
    },[])

    useEffect(()=>{
        fetchDevices();
    },[user])

    const fetchDevices = async () => {
        console.log("Before fetching devices...");
        if(user){
            console.log("Fetching devices...");
            fetch('https://mist-server.onrender.com/data/device',{
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': localStorage.getItem('access_token') || '',
                    'X-Device-ID': localStorage.getItem('device_id') || '',
                },
                credentials: 'include',
            }).then(res => res.json())
            .then(data => {
                console.log(data);
                setDevices(data.data.devices);
            }).catch(error => {
                console.error('Error fetching devices:', error);
            });
        }
    }

    const handleConnect = async (deviceID: string) => {
            try{
                await window.api.webrtc.createPeerConnection(deviceID);
                setTargetDevice(devices.find(device => device.ID === deviceID) || null);
                navigate('/fileNavigator');
            } catch (error) {
                console.error('Error establishing WebRTC connection:', error);
            }
        }

    return (
        <div>
            <TitleBar />
            <div className="pt-[3rem] flex flex-col items-center">
                <div className="text">
                    <span className="ts">Welcome {user && user.userName}&nbsp;{user && user.lastName}</span>
                </div>
                {(() => {
                    const height = 20; // in rem
                    const width = 40;
                    return (
                        <div style={{ width: `${width}rem`, height: `${height*0.5}rem` }} className="shadow-inner relative flex flex-col items-center overflow-hidden">
                            <div style={{ height: '0.3rem', width: `${width * 0.5}rem` }} className="bg-cyan-400 absolute top-0 z-30"></div>
                            <div style={{ width: `${width * 1.5}rem`, height: `${height}rem`, top: `-${height / 2}rem`, left: `-${width / 2}rem` }} className="bg-conic-90/hsl from-transparent to-black to-50% absolute z-20"></div>
                            <div style={{ width: `${width * 1.5}rem`, height: `${height}rem`, top: `-${height / 2}rem`, right: `-${width / 2}rem` }} className="bg-conic-270/hsl from-black to-transparent from-50% absolute z-20"></div>
                            <div style={{ width: `${width * 0.5}rem`, height: `${height / 2}rem` }} className="bg-gradient-to-b from-cyan-700/95 to-black absolute z-10"></div>
                            <div style={{ width: `${width * 0.5}rem`, height: `${height / 2}rem`, left: `-${width / 4}rem` }} className="bg-gradient-to-b from-cyan-700/95 to-black absolute z-10"></div>
                            <div style={{ width: `${width * 0.5}rem`, height: `${height / 2}rem`, right: `-${width / 4}rem` }} className="bg-gradient-to-b from-cyan-700/95 to-black absolute z-10"></div>
                        </div>
                    );
                })()}
                <div className="pt-[1rem] flex flex-col items-center w-1/2 gap-5">
                    <div className="flex items-center gap-2">
                        <h2 className = "text-2xl font-bold">Devices</h2>
                        <img src={Refresh} alt="Refresh" className="w-6 h-6 cursor-pointer" onClick={fetchDevices} />
                    </div>
                    <div className="w-full flex flex-col items-center gap-2">
                        {devices?.filter((device: any) => device.ID !== localStorage.getItem('device_id'))
                            .map((device: any) => (
                                <Device Name={device.Name} Online={device.Online} OS={device.OS} key={device.ID} ID={device.ID} handleConnect={handleConnect} />
                            ))}
                    </div>
                </div>
            </div>
        </div>
    );
}

function Device(props: any) {
    return (
        <>
            <div className="flex items-center justify-between bg-black hover:bg-slate-900/80 text-white rounded-lg w-full max-w-[50rem] py-8 my-4 px-8 transition-all duration-50">
                <div className="flex items-center gap-4">
                    <img src={DesktopSVG} alt="Desktop" className="w-7 h-7" />
                    <span>{props.Name}</span>
                </div>
        
                <div className="flex items-center justify-between gap-8">
                    <span>{props.OS ? props.OS : "Unknown"}</span>
                    <div className="flex items-center gap-2">
                        <span style = {{color: props.Online ? "green" : "red"}}>{props.Online ? "Online" : "Offline"}</span>
                        <img 
                            onClick={() => {
                                if (props.Online) {
                                    props.handleConnect(props.ID);
                                }
                            }}
                            src={ConnectSVG} 
                            alt="Connect" 
                            className="w-6 h-6" 
                            style={{ opacity: props.Online ? 1 : 0.5 , cursor: props.Online ? "pointer" : "not-allowed"}} 
                        />
                    </div>
                </div>
            </div>
        </>
    );
}

export default Dashboard;