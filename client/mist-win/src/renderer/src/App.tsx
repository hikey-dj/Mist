import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import LandingPage from './views/homePages/LandingPage';
import Dashboard from './views/homePages/Dashboard';
import FileNav from './views/fileNavigator/fileNavigator';
import Profile from './views/profilePages/Profile';
import { useEffect, useState } from 'react';

function App(): JSX.Element {
  // You can add authentication state here later
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [targetDevice, setTargetDevice] = useState<Device | null>(null);
  //const webRTCManager = useRef<WebRTCManager | null>(null);

  // Check if user is already authenticated
	// useEffect(()=>{
	// 	// Fetch all states from backend
	// 	const fetchStates = async () => {
	// 		try {
	// 			const response = await window.api.getAllStates();
	// 			if (response) {
	// 				setIsAuthenticated(true);
	// 				setUser(response);
	// 			}
	// 		} catch (error) {
	// 			console.error('Error fetching states:', error);
	// 		}
	// 	};

	// 	fetchStates();    
  //   console.log(window.navigator.platform);
	// },[]);  


  useEffect(() => {
    refreshAccessToken();
    const interval = setInterval(() => refreshAccessToken(), 1000 * 60);
    return () => clearInterval(interval);
  }, [isAuthenticated]);

  const refreshAccessToken = async () => {
    if(!isAuthenticated) return;
    const result: any = await window.api.refreshAccessToken();
    if (result.success) {
      localStorage.setItem('access_token', result.accessToken);
      console.log('Access token refreshed');
    }
    else {
      console.error('Error refreshing access token:', result.error);
      if(result.error === 'Login required') {
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        setUser(null);
        setIsAuthenticated(false);
      }
    }
  }

  return (
    <Router>
      <Routes>
        <Route path="/" element={!isAuthenticated ? <LandingPage setUser={setUser} setIsAuthenticated={setIsAuthenticated} />
                                                 : <Navigate to="/dashboard" />} />
        <Route 
          path="/dashboard" element={isAuthenticated ? <Dashboard user={user} setTargetDevice={setTargetDevice}/> 
                                                     : <Navigate to="/" />} 
        />
        <Route path="/fileNavigator" element={<FileNav _user={user} targetDevice={targetDevice} />} />
        <Route path="/profile" element={isAuthenticated ? <Profile user={user} setUser={setUser} setIsAuthenticated={setIsAuthenticated} />
                                                         : <Navigate to="/" />}
        />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </Router>
  );
}

export default App;