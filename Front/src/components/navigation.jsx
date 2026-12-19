const Navigation = ({links}) => {
  return (
    <nav>
        <ul className="menu">
            {links.map((link, index) => (
                <li className="sousmenu" key={index}>
                    <a href={link.url}>{link.text}</a>
                </li>
            ))}
        </ul>
    </nav>
  );
}

export default Navigation;
