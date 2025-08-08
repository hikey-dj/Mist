import Versions from '../../components/Versions';
import electronLogo from '../../assets/electron.svg';
import { useEffect, useState } from 'react';

type LandingPageProps = {
	setUser: (user: User) => void;
	setIsAuthenticated: (isAuthenticated: boolean) => void;
};

function LandingPage({ setUser, setIsAuthenticated }: LandingPageProps) {
	const [isLoading, setIsLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(()=>{
		// Fetch all states from backend
		const fetchStates = async () => {
			setIsLoading(true);
			try {
				const response = await window.api.getAllStates();
				if (response) {
					setIsAuthenticated(true);
					setUser(response);
				}
			} catch (error) {
				console.error('Error fetching states:', error);
			}
			setIsLoading(false);
		};

		fetchStates();
	},[]);  	

	// Listen for auth port and success
	useEffect(() => {
		// Listen for auth success
		const removeSuccessListener = window.api.onAuthSuccess((data) => {
			data = JSON.parse(data);
			console.log('Auth successful:', data);
			setUser({
				accessToken: data.accessToken,
				refreshToken: data.refreshToken,
				email: data['email'],
				userName: data['userName'],
				lastName: data['lastName'],
				deviceId: data['uid'],
			});
			setIsLoading(false);

			// Store tokens in localStorage or a secure store
			localStorage.setItem('access_token', data.accessToken);
			localStorage.setItem('refresh_token', data.refreshToken);
			localStorage.setItem('device_id', data.deviceID);
			localStorage.setItem('email', data.email);
			localStorage.setItem('user_name', data.userName);
			localStorage.setItem('last_name', data.lastName);

			setIsAuthenticated(true);
		});

		// Listen for auth errors
		const removeErrorListener = window.api.onAuthError((errorMsg) => {
			console.error('Auth error:', errorMsg);
			setError(errorMsg);
			setIsLoading(false);
		});

		return () => {
			removeSuccessListener();
			removeErrorListener();
		};
	}, []);

	const handleLogin = async () => {
		// Get auth port from backend
		const authPort = await window.api.getAuthPort();

		if (!authPort) {
			setError('Auth server not ready. Please try again.');
			return;
		}

		setIsLoading(true);
		setError(null);

		// Request OAuth URL from backend with port
		fetch(`https://mist-server.onrender.com/auth/login?port=${authPort}`, {
			method: 'GET',
			headers: {
				'X-Device-ID': localStorage.getItem('device_id') || '', // Include device ID if available
                    // Get the OS of the current device
                    'X-OS': window.navigator.platform,				
			},
			credentials: 'include',
		})
			.then((response) => {
				if (!response.ok) {
					return response.text().then((text) => {
						throw new Error(`HTTP error! status: ${response.status}, text: ${text}`);
					});
				}
				return response.json();
			})
			.then((data) => {
				// Open OAuth URL in browser
				window.api.openExternalUrl(data.auth_url);
			})
			.catch((err) => {
				console.error('Login error:', err);
				setError(err.message);
				setIsLoading(false);
			});
	};

	return (
		<div className='landing-page'>
			<img alt="logo" className="logo" src={electronLogo} />
			<div className="text">
				<span className="ts">Mist</span>
				&nbsp;a cross-platform storage connection <span className="react">application</span>
			</div>
			<div className="actions">
				{isLoading ? (
					<div className="action loading">
						<a>Loading..</a>
					</div>
				) : (
					<div className="action" onClick={handleLogin}>
						<a>Login</a>
					</div>
				)}
				{error && <div className="error">{error}</div>}
			</div>
			<Versions></Versions>
		</div>
	);
}

export default LandingPage;
