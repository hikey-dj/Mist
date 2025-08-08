import TitleBar from "@renderer/components/TitleBar"
import LeftArrow from "@renderer/assets/leftArrow.svg"
import Background from "@renderer/assets/mist__tree_bg.jpg"
import Edit from "@renderer/assets/Edit.svg"
import Loading from "@renderer/assets/Loading.svg"
import { useEffect, useState } from "react";
import { TextField, Button } from "@mui/material";
//import { useNavigate } from "react-router-dom";

interface ProfileProps {
    user: User|null;
    setIsAuthenticated: (isAuthenticated: boolean) => void;
    setUser: (user: User|null) => void;
}

function Profile({user, setIsAuthenticated, setUser}: ProfileProps) {
    const [devices, setDevices] = useState<Device[]>([]);
    const [userDetails, setUserDetails] = useState<any>(user);
    const [thisDevice, setThisDevice] = useState<Device|null>(null);
    const [showPopup, setShowPopup] = useState(false);
    const [newDeviceName, setNewDeviceName] = useState('');
    const [newDeviceOS, setnewDeviceOS] = useState('');
    const [loading, setLoading] = useState(true);

    //const navigate = useNavigate();

    // Fetch devices and user details on component mount
    useEffect(()=>{
        fetchData();
    },[])

    const fetchData = async () => {
        setLoading(true)
        const promise1 = fetch('https://mist-server.onrender.com/data/profile',{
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
            setUserDetails(data.data.user);
            setDevices(data.data.user.devices);
        }).catch(error => {
            console.error('Error fetching devices:', error);
        });

        const promise2 = fetch(`https://mist-server.onrender.com/data/device/${localStorage.getItem('device_id')}`,{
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
                setThisDevice(data.data.device);
                setnewDeviceOS(data.data.device.OS);
                setNewDeviceName(data.data.device.Name);
            }).catch(error => {
                console.error('Error fetching devices:', error);
            });

        await Promise.all([promise1, promise2]);
        setLoading(false);
    }        

    const openPopup = () => {
        setShowPopup(true);
    }

    const handleDeleteDevice = async () => {
        const response = window.confirm("Are you sure you want to delete this device? This action cannot be undone.");
        console.log("response", response);
        if (response) {
            setLoading(true);
            console.log("Delete Device:", thisDevice?.ID);
            fetch (`https://mist-server.onrender.com/data/device/delete/${thisDevice?.ID}`,{
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': localStorage.getItem('access_token') || '',
                'X-Device-ID': localStorage.getItem('device_id') || '',
            },
            credentials: 'include',
            }).then(res => res.json())
            .then(async (data) => {
            console.log(data);
            if (data.status === 'success') {
                setDevices(devices.filter(device => device.ID !== thisDevice?.ID));
                setThisDevice(null);
                await window.api.deleteDeviceData();
                localStorage.removeItem('access_token');
                localStorage.removeItem('refresh_token');
                localStorage.removeItem('device_id');
                localStorage.removeItem('email');
                localStorage.removeItem('user_name');
                localStorage.removeItem('last_name');
                setLoading(false);
                setUser(null);
                setIsAuthenticated(false);
            } else {
                console.error('Error deleting device:', data.message);
            }
            });
        }
    }

    const handleLogout = async () => {
        setLoading(true);
        await window.api.logout();
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        setLoading(false);
        setUser(null);
        setIsAuthenticated(false);
    }

    const handleUpdateDevice = async () => {
        setShowPopup(false);
        setLoading(true);
        await fetch(`https://mist-server.onrender.com/data/device/update/${thisDevice?.ID}`,{
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': localStorage.getItem('access_token') || '',
                'X-Device-ID': localStorage.getItem('device_id') || '',
            },
            credentials: 'include',
            body: JSON.stringify({
                name: newDeviceName,
                os: newDeviceOS,
            }),
        }).then(res => res.json())
        .then(data => {
            console.log(data);
            if (data.status === 'success') {
                setDevices(devices.map(device => device.ID === thisDevice?.ID ? {...device, Name: newDeviceName, OS: newDeviceOS} : device));
                setThisDevice({...thisDevice!, Name: newDeviceName, OS: newDeviceOS});
            } else {
                console.error('Error updating device:', data.message);
            }
        });
        setLoading(false);
        //Refresh the page to see the changes
        fetchData();
    }

    const handleDeleteUser = async () => {
        const response = window.confirm("Are you sure you want to delete your account? This action cannot be undone.");
        console.log("response", response);
        if (response) {
            setLoading(true);
            console.log("Delete User:", userDetails?.email);
            fetch (`https://mist-server.onrender.com/data/user/delete`,{
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': localStorage.getItem('access_token') || '',
                'X-Device-ID': localStorage.getItem('device_id') || '',
            },
            credentials: 'include',
            }).then(res => res.json())
            .then(async (data) => {
            console.log(data);
            if (data.status === 'success') {
                setDevices([]);
                setThisDevice(null);
                await window.api.deleteDeviceData();
                localStorage.removeItem('access_token');
                localStorage.removeItem('refresh_token');
                localStorage.removeItem('device_id');
                localStorage.removeItem('email');
                localStorage.removeItem('user_name');
                localStorage.removeItem('last_name');
                setLoading(false);
                setUser(null);
                setIsAuthenticated(false);
            } else {
                console.error('Error deleting user:', data.message);
            }
            });
        }
    }

    return (
        <div style={{ position: 'relative', backgroundAttachment: 'fixed' }}>
            <div style={{ backgroundImage: `url(${Background})`, backgroundSize: 'cover', opacity: 0.17, position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: -1 }}></div>
            <TitleBar/>
            <div className="pt-[3rem] flex flex-col items-center gap-10" >
                <div className="relative w-1/2">
                    <img src = {LeftArrow} className="absolute top-0 left-0 w-13 h-8 pl-5"
                         onClick={() => window.history.back()} 
                         style={{ cursor: "pointer" }}
                    />
                    <h1 className="text-3xl font-bold text-center mt-10">Profile</h1>
                </div>
                <p className="text-2xl font-bold mt-10">User Details</p>
                <div className="flex flex-col items-center justify-center w-full">
                    <div className="flex justify-between w-1/2 mt-10 p-5">
                        <p className="text-xl font-bold">Name:</p>
                        <p className="text-xl">{userDetails.name + ' ' + userDetails.lastname}</p>
                    </div>
                    <div className="flex justify-between w-1/2 mt-10 p-5">
                        <p className="text-xl font-bold">Email:</p>
                        <p className="text-xl">{userDetails.email}</p>
                    </div>
                    <div className="flex justify-between w-1/2 mt-10 p-5">
                        <p className="text-xl font-bold">Devices:</p>
                        <p className="text-xl">{devices.length}</p>
                    </div>
                    <div className="flex justify-between w-1/2 mt-10 p-5">
                        <p className="text-xl font-bold">Profile Created On:</p>
                        <p className="text-xl">{new Date(userDetails.createdAt).toLocaleDateString()}</p>
                    </div>
                </div>
                <div className="flex gap-2 items-center">
                    <p className="text-2xl font-bold mt-10">Device Details</p>
                    <img src={Edit} alt="Edit" className="w-5 h-5 cursor-pointer" onClick={openPopup} />
                </div>
                <div className="flex flex-col items-center justify-center w-full">
                    <div className="flex justify-between w-1/2 mt-10 p-5">
                        <p className="text-xl font-bold">Device ID:</p>
                        <p className="text-xl">{thisDevice?.ID}</p>
                    </div>
                    <div className="flex justify-between w-1/2 mt-10 p-5">
                        <p className="text-xl font-bold">Device Name:</p>
                        <p className="text-xl">{thisDevice?.Name}</p>
                    </div>
                    <div className="flex justify-between w-1/2 mt-10 p-5">
                        <p className="text-xl font-bold">Device OS:</p>
                        <p className="text-xl">{thisDevice?.OS}</p>
                    </div>
                    <div className="flex justify-between w-1/2 mt-10 p-5">
                        <p className="text-xl font-bold">Device Created On:</p>
                        <p className="text-xl">{thisDevice?.CreatedAt ? new Date(thisDevice.CreatedAt).toLocaleDateString() : "N/A"}</p>
                    </div>
                </div>
                <div className="flex flex-col items-center justify-center w-full">
                    <div 
                        className="flex text-red-500 p-4 text-xl cursor-pointer"
                        onClick ={handleDeleteDevice}
                    >
                        <p className="font-bold">Delete Device</p>
                    </div>
                    <div 
                        className="flex text-red-500 p-4 text-xl cursor-pointer"
                        onClick ={handleLogout}
                    >
                        <p className="font-bold">Logout</p>
                    </div>
                    <div 
                        className="flex text-red-500 p-4 text-xl cursor-pointer"
                        onClick ={handleDeleteUser}
                    >
                        <p className="font-bold">Delete Account and All Devices</p>
                    </div>
                </div>
            </div>
            {showPopup && (
                <div className="fixed inset-0 flex items-center justify-center z-50 bg-black/50 w-full h-full">
                    <div className="bg-black rounded-lg shadow-lg p-6 w-1/6 min-w-[20rem] max-w-[30rem]">
                        <h2 className="text-2xl font-bold text-white">Edit Device</h2>
                        <div className="py-2"></div>
                        <TextField 
                            placeholder="Enter new device name" 
                            className="w-full mb-4 pt-2"
                            required 
                            inputProps={{ 'aria-label': 'Device Name', style: { color: 'white' } }}
                            value={newDeviceName}
                            onChange={(e) => setNewDeviceName(e.target.value)}
                            InputLabelProps={{
                                style: { color: 'white' },
                            }}
                            sx={{
                                '& .MuiOutlinedInput-root': {
                                    '& fieldset': {
                                        borderColor: 'gray',
                                    },
                                    '&:hover fieldset': {
                                        borderColor: 'white',
                                    },
                                },
                            }}
                        />
                        <div className="py-1"></div>
                        <TextField 
                            placeholder="Enter new device OS" 
                            className="w-full mb-4 pt-2"
                            required 
                            inputProps={{ 'aria-label': 'Device OS', style: { color: 'white' } }}
                            value={newDeviceOS}
                            onChange={(e) => setnewDeviceOS(e.target.value)}
                            InputLabelProps={{
                                style: { color: 'white' },
                            }}
                            sx={{
                                '& .MuiOutlinedInput-root': {
                                    '& fieldset': {
                                        borderColor: 'gray',
                                    },
                                    '&:hover fieldset': {
                                        borderColor: 'white',
                                    },                                    
                                },
                            }}
                        />
                        <div className="py-1"></div>
                        <div className="flex justify-end mt-8 pt-4">
                            <Button 
                                variant="contained" 
                                color="primary" 
                                onClick={handleUpdateDevice}
                                style={{ marginRight: '8px' }}
                            >
                                Save
                            </Button>
                            <Button 
                                variant="contained" 
                                style={{ backgroundColor: 'red', color: 'white' }}
                                onClick={() => setShowPopup(false)}
                            >
                                Cancel
                            </Button>
                        </div>
                    </div>
                </div>
            )}
            {loading ?
                <div className = "fixed top-0 left-0 w-full h-full bg-black/50 z-50 flex items-center justify-center">
                    <div className="fixed top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2">
                        <img className="w-20 h-20" src={Loading} alt="Loading..." />
                    </div>
                </div>
                : null
            }
        </div>
    );
}

export default Profile;