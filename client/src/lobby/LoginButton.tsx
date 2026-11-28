import { motion } from 'framer-motion';
import { sfx } from '../lib/sfx';
import { loginButtonUrl } from './assets';

/** The host's login button: the "เข้าสู่ระบบ" plaque artwork (label painted in). Submits the surrounding form. */
export function LoginButton({ label }: { label: string }) {
  return (
    <motion.button
      type="submit"
      aria-label={label}
      onClick={() => sfx.click()}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.95, y: 3 }}
      transition={{ type: 'spring', stiffness: 500, damping: 22 }}
      className="join-art login-art"
      style={{ backgroundImage: `url(${loginButtonUrl})` }}
    />
  );
}
