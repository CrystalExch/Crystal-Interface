import { Link, type LinkProps } from 'react-router-dom';
import { isLaunchAllowed } from '../../launchMode';

const GatedLink = (props: LinkProps) => {
  const to = String(props.to);
  if (to !== '/' && !isLaunchAllowed(to)) return null;
  return <Link {...props} />;
};

export default GatedLink;
