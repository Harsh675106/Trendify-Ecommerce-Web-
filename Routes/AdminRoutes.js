const express = require("express");
const router = express.Router();
const ADMIN_CREDENTIALS = require("../models/AdminLogin");

// 🔒 Middleware to protect admin routes
function isAdmin(req, res, next) {
    if (req.session && req.session.admin) {
        return next();
    }
    return res.redirect("/admin-login");
}

// 🧾 Render admin login form
router.get("/admin-login", (req, res) => {
    res.render("admin-loginForm"); // Make sure you have this EJS file
});

// ✅ Handle admin login
router.post("/admin-login", (req, res) => {
    const { username, password } = req.body;

    if (
        username === ADMIN_CREDENTIALS.username &&
        password === ADMIN_CREDENTIALS.password
    ) {
        req.session.admin = true; // Set admin session
        return res.redirect("/admin");
    }

    return res.status(400).render("error", {
        errorMessage: "Invalid credentials. Try again.",
    });
});

// 🔐 Protected Admin Dashboard
router.get("/admin", isAdmin, (req, res) => {
    res.render("admin");
});

// 🔐 Protected Fashion Product Page
router.get("/fashionProduct", isAdmin, (req, res) => {
    res.render("fashionProduct");
});

// 🔓 Admin Logout
router.get("/logout", (req, res) => {
    req.session.destroy(() => {
        res.redirect("/admin-login");
    });
});

module.exports = router;
