const JWT = require("jsonwebtoken");
const { JWT_SECRET } = process.env;
const IDLE_TIMEOUT_SECONDS = process.env.IDLE_TIMEOUT_SECONDS
    ? parseInt(process.env.IDLE_TIMEOUT_SECONDS, 10)
    : 15 * 60;

const verificationToken = (req, res, next) => {
    const token = req.cookies && req.cookies.token;
    if (!token) {
        return res.status(401).json({ error: "Token manquant" });
    }

    let decoded;
    try {
        decoded = JWT.verify(token, JWT_SECRET);
    } catch (error) {
        res.clearCookie("token");
        return res.status(401).json({ error: "Token invalide" });
    }

    const now = Math.floor(Date.now() / 1000);
    if (
        typeof decoded.id === "undefined" ||
        typeof decoded.role !== "string" ||
        typeof decoded.exp !== "number" ||
        typeof decoded.lastActivity !== "number"
    ) {
        res.clearCookie("token");
        return res.status(401).json({ error: "Token invalide" });
    }

    if (now - decoded.lastActivity >= IDLE_TIMEOUT_SECONDS) {
        res.clearCookie("token");
        return res.status(401).json({ error: "Session expirée après inactivité" });
    }

    const renewedToken = JWT.sign(
        {
            id: decoded.id,
            role: decoded.role,
            lastActivity: now,
            exp: decoded.exp
        },
        JWT_SECRET
    );
    const remainingLifetime = decoded.exp - now;

    res.cookie("token", renewedToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        maxAge: Math.min(IDLE_TIMEOUT_SECONDS * 1000, remainingLifetime * 1000)
    });

    decoded.lastActivity = now;
    req.user = decoded;
    next();
};

const verifierTokenOptionnel = (req, res, next) => {
    if (!req.cookies || !req.cookies.token) {
        return next();
    }

    return verificationToken(req, res, next);
};

module.exports = {verificationToken, verifierTokenOptionnel};