const Formulaire = ({ onSubmit, children, liens }) => {
  const handleSubmit = (event) => {
    event.preventDefault();
    onSubmit(event);
  };

  return (
    <form onSubmit={onSubmit ? handleSubmit : undefined}>
      
      {children}
      {liens && <nav aria-label="Liens du formulaire"> {liens} </nav>}
    </form>
  );
};


const Input = ({ type, name, value, onChange, placeholder }) => {
  return (
    <input
        type={type}
        name={name}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
    />
  );
}

const Bouton = ({ type, children, disabled }) => {
  return (
    <button type={type} disabled={disabled}>
        {children}
    </button>
  );
}

export { Formulaire, Input, Bouton };