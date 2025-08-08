import { useNavigate } from "react-router-dom";

function TitleBar() {
    const navigate = useNavigate();

    const handleProfile = () => {
        navigate('/profile')
    }

  return (
    <div className="flex justify-between items-center w-full bg-linear-180 from-gray-600 hover:from-[#6a72828A] from-0% to-transparent to-100%  transition duration-300">
        <div className="text-white font-[600] text-[2rem] py-2 px-8">Mist</div>
        <div className="flex items-center h-full">
            <div className="text-white font-[400] text-[1rem] py-2 px-8">
                <button onClick={handleProfile} className="hover:cursor-pointer">Profile</button>
            </div>
        </div>
    </div>
  );
}

export default TitleBar;