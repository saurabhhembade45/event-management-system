import { createContext, useContext, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { loginUser, registerUser, verifyOtpUser, resendOtpUser, getDashboard, logoutUser } from '../api/auth';

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      const stored = localStorage.getItem('user');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && (parsed.username || parsed.name || parsed.email)) return parsed;
      }
      return null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    localStorage.removeItem('token');
    const fetchUser = async () => {
      try {
        const res = await getDashboard();
        if (res.data.success) {
          setUser(res.data.user);
          localStorage.setItem('user', JSON.stringify(res.data.user));
        } else {
          localStorage.removeItem('user');
          setUser(null);
        }
      } catch {
        localStorage.removeItem('user');
        setUser(null);
      }
      setLoading(false);
    };
    fetchUser();
  }, []);

  const login = async (data) => {
    try {
      const res = await loginUser(data);
      if (res.data.success) {
        localStorage.setItem('user', JSON.stringify(res.data.user));
        setUser(res.data.user);
        toast.success(res.data.message || 'Logged in successfully');
        navigate('/dashboard');
      }
    } catch (error) {
      const responseData = error.response?.data;
      if (responseData?.requiresVerification === true) {
        toast.error(responseData.message || 'Please verify your email');
        navigate('/verify-otp', {
          state: {
            email: responseData.email || data.email,
            deliveryFailed: responseData.deliveryFailed === true,
          },
        });
      } else {
        toast.error(responseData?.message || 'Login failed');
      }
    }
  };

  const register = async (data) => {
    try {
      const res = await registerUser(data);
      if (res.data.success) {
        toast.success(res.data.message || 'Email provider accepted your verification code');
        navigate('/verify-otp', {
          state: { email: res.data.email || data.email, deliveryFailed: false },
        });
      }
    } catch (error) {
      const responseData = error.response?.data;
      if (responseData?.requiresVerification === true) {
        toast.error(responseData.message || 'Your registration is awaiting email verification');
        navigate('/verify-otp', {
          state: {
            email: responseData.email || data.email,
            deliveryFailed: responseData.deliveryFailed === true,
          },
        });
      } else {
        toast.error(responseData?.message || 'Registration failed');
      }
    }
  };

  const verifyOtp = async (data) => {
    try {
      const res = await verifyOtpUser(data);
      if (res.data.success) {
        const userData = res.data.user;

        if (userData) {
          localStorage.setItem('user', JSON.stringify(userData));
          setUser(userData);
        }

        toast.success(res.data.message || 'Account verified! Welcome to Eventopia 🎉');
        navigate('/dashboard', { replace: true });
        return true;
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Verification failed');
      return false;
    }
  };

  const resendOtp = async (data) => {
    try {
      const res = await resendOtpUser(data);
      if (res.data.success) {
        toast.success(res.data.message || 'New OTP sent!');
        return { success: true };
      }
    } catch (error) {
      const msg = error.response?.data?.message || 'Failed to resend OTP';
      toast.error(msg);
      return { 
        success: false, 
        retryAfterSeconds: error.response?.data?.retryAfterSeconds 
      };
    }
  };

  const logout = async () => {
    try {
      await logoutUser();
    } catch {
      toast.error('Could not confirm server logout. Your local session was cleared.');
    } finally {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      setUser(null);
      navigate('/login');
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, verifyOtp, resendOtp, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);