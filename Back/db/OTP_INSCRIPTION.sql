-- Pour une base déjà créée; inutile si creation_bdd_v3.sql a déjà créé cette table.
CREATE TABLE IF NOT EXISTS Inscription_Client_En_Attente (
    email           VARCHAR(255) NOT NULL,
    id_utilisateur  VARCHAR(255) NOT NULL,
    mdp             VARCHAR(255) NOT NULL,
    telephone       VARCHAR(20)  NOT NULL,
    nom             VARCHAR(100) NOT NULL,
    prenom          VARCHAR(100) NOT NULL,
    numero          VARCHAR(10)  NOT NULL,
    rue             VARCHAR(150) NOT NULL,
    code_postal     CHAR(5)      NOT NULL,
    ville           VARCHAR(100) NOT NULL,
    code_hash       VARCHAR(255) NOT NULL,
    tentatives      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    date_expiration DATETIME     NOT NULL,
    date_envoi      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_inscription_client_attente PRIMARY KEY (email),
    CONSTRAINT uq_inscription_client_attente_id UNIQUE (id_utilisateur),
    INDEX idx_inscription_client_attente_expiration (date_expiration)
) ENGINE = InnoDB;
