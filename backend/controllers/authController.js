const fs = require("node:fs");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Department = require("../models/Department");
const generateToken = require("../utils/generateToken");
const { generateAppealToken, verifyAppealToken } = generateToken;
const { getIsConnected } = require("../config/db");
const { invalidateUserAndDeptCaches } = require("../lib/redisCache");
const { sendPasswordResetEmail } = require("../utils/emailService");
const { createNotification } = require("./notificationController");

// Canonical Municipal Departments
const DEFAULT_DEPARTMENTS_DATA = [
  {
    _id: "660000000000000000000011",
    departmentName: "Roads & Infrastructure",
    description: "Potholes, footpaths, divider repairs and road maintenance",
  },
  {
    _id: "660000000000000000000012",
    departmentName: "Water Supply Department",
    description: "Pipeline leaks, drinking water contamination, pressure and supply issues",
  },
  {
    _id: "660000000000000000000013",
    departmentName: "Sanitation Department",
    description: "Garbage collection, overflowing dumpsters, sewage and cleanliness",
  },
  {
    _id: "660000000000000000000014",
    departmentName: "Electricity Department",
    description: "Streetlights, exposed cables, power outages and transformer maintenance",
  },
  {
    _id: "660000000000000000000015",
    departmentName: "Public Safety Department",
    description: "Deep open manholes, hazardous structural risks and danger zones",
  },
];

// Pre-seeded demo accounts (passwords hashed with bcrypt)
const DEFAULT_USERS = [
  {
    _id: "660000000000000000000001",
    name: "Ramesh Sharma",
    email: "citizen@example.com",
    passwordHash: bcrypt.hashSync("password123", 10),
    phone: "+91 98765 43210",
    address: "Sector 14, Main Road, New Delhi",
    role: "client",
    department: null,
  },
  // 1. Roads Department Officer
  {
    _id: "660000000000000000000002",
    name: "Rajesh Sharma",
    email: "officer.roads@example.com",
    passwordHash: bcrypt.hashSync("password123", 10),
    phone: "+91 98111 22334",
    address: "Municipal Road Works Office, Ward 4",
    role: "officer",
    department: "Roads & Infrastructure",
    departmentId: "660000000000000000000011",
  },
  // Legacy alias for general officer demo
  {
    _id: "660000000000000000000020",
    name: "Vikram Malhotra",
    email: "officer@example.com",
    passwordHash: bcrypt.hashSync("password123", 10),
    phone: "+91 98111 22330",
    address: "Municipal Corporation Office, Ward 4",
    role: "officer",
    department: "Roads & Infrastructure",
    departmentId: "660000000000000000000011",
  },
  // 2. Water Supply Department Officer
  {
    _id: "660000000000000000000004",
    name: "Priya Verma",
    email: "officer.water@example.com",
    passwordHash: bcrypt.hashSync("password123", 10),
    phone: "+91 98111 55667",
    address: "Water Works Division, Jal Board HQ",
    role: "officer",
    department: "Water Supply Department",
    departmentId: "660000000000000000000012",
  },
  // 3. Sanitation Department Officer
  {
    _id: "660000000000000000000005",
    name: "Amit Kumar",
    email: "officer.sanitation@example.com",
    passwordHash: bcrypt.hashSync("password123", 10),
    phone: "+91 98111 77889",
    address: "Swachhata Division Office, Municipal Zone 2",
    role: "officer",
    department: "Sanitation Department",
    departmentId: "660000000000000000000013",
  },
  // 4. Electricity Department Officer
  {
    _id: "660000000000000000000006",
    name: "Sunita Rao",
    email: "officer.electricity@example.com",
    passwordHash: bcrypt.hashSync("password123", 10),
    phone: "+91 98111 99001",
    address: "City Power & Streetlight Command Center",
    role: "officer",
    department: "Electricity Department",
    departmentId: "660000000000000000000014",
  },
  // 5. Public Safety Department Officer
  {
    _id: "660000000000000000000007",
    name: "Inspector Meena Joshi",
    email: "officer.safety@example.com",
    passwordHash: bcrypt.hashSync("password123", 10),
    phone: "+91 98111 33442",
    address: "Disaster & Civic Safety Rapid Response Cell",
    role: "officer",
    department: "Public Safety Department",
    departmentId: "660000000000000000000015",
  },
  // 6. Central Administrator
  {
    _id: "660000000000000000000003",
    name: "Central Administrator",
    email: "admin@example.com",
    passwordHash: bcrypt.hashSync("password123", 10),
    phone: "+91 98222 33445",
    address: "Municipal HQ, Administrator Wing",
    role: "admin",
    department: null,
  },
];

// In-memory runtime store for when MongoDB daemon is not running (shared via globalThis & persisted in dev)
const shouldPersistUsers =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PHASE !== "phase-production-build" &&
  !process.env.CI;
const USERS_DATA_DIR = path.resolve(process.cwd(), "data");
const USERS_STORE_FILE = path.join(USERS_DATA_DIR, "inMemoryUsers.json");

function loadUsersFromDisk() {
  if (!shouldPersistUsers || !fs.existsSync(USERS_STORE_FILE)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(USERS_STORE_FILE, "utf-8"));
    return Array.isArray(parsed) ? parsed : null;
  } catch (err) {
    console.warn("Failed to read stored users from disk:", err.message);
    return null;
  }
}

function persistUsers() {
  if (!shouldPersistUsers) return;
  try {
    if (!fs.existsSync(USERS_DATA_DIR)) {
      fs.mkdirSync(USERS_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(
      USERS_STORE_FILE,
      JSON.stringify(globalThis.__smart_inMemoryUsers__ || [], null, 2),
      "utf-8"
    );
  } catch (err) {
    console.warn("Failed to persist users to disk:", err.message);
  }
}

function mergeUsers(base, incoming) {
  const byEmail = new Map();
  for (const u of base) {
    if (u?.email) byEmail.set(u.email.toLowerCase(), u);
  }
  for (const u of incoming) {
    if (u?.email) byEmail.set(u.email.toLowerCase(), u);
  }
  return Array.from(byEmail.values());
}

if (!globalThis.__smart_inMemoryUsers__) {
  const loaded = loadUsersFromDisk();
  globalThis.__smart_inMemoryUsers__ = loaded
    ? mergeUsers(DEFAULT_USERS, loaded)
    : [...DEFAULT_USERS];
  if (!loaded && shouldPersistUsers) {
    persistUsers();
  }
}

const inMemoryUsers = globalThis.__smart_inMemoryUsers__;

function syncUsersFromDisk() {
  const loaded = loadUsersFromDisk();
  if (!loaded) return;
  const merged = mergeUsers(inMemoryUsers, loaded);
  inMemoryUsers.splice(0, inMemoryUsers.length, ...merged);
}

// Helper to normalize & merge appeals across DB and disk store without duplicates
function mergeAppealLists(primary = [], secondary = []) {
  const byId = new Map();
  for (const item of [...(Array.isArray(primary) ? primary : []), ...(Array.isArray(secondary) ? secondary : [])]) {
    if (!item || typeof item !== "object") continue;
    const plain = typeof item.toObject === "function" ? item.toObject() : { ...item };
    const key = String(plain._id || `${plain.createdAt || ""}_${plain.message || ""}`);
    const existing = byId.get(key);
    if (!existing) {
      byId.set(key, plain);
    } else {
      // Prefer reviewed/resolved or adminReply-enriched version
      byId.set(key, {
        ...existing,
        ...plain,
        adminReply: plain.adminReply || existing.adminReply || "",
        status:
          plain.status === "Resolved" || existing.status === "Resolved"
            ? "Resolved"
            : plain.status === "Reviewed" || existing.status === "Reviewed"
            ? "Reviewed"
            : "Pending",
      });
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
}

function buildBlockedLoginResponse(account) {
  const isOfficerRole = normalizeRole(account?.role) === "officer";
  if (isOfficerRole) {
    return {
      code: "ACCOUNT_SUSPENDED",
      message: "This officer account has been suspended by the Central Administrator. Contact HQ for clearance.",
    };
  }
  syncUsersFromDisk();
  const memFallback = inMemoryUsers.find(
    (u) =>
      String(u._id) === String(account?._id) ||
      (account?.email && u.email?.toLowerCase() === account.email.toLowerCase())
  );
  const mergedAppeals = mergeAppealLists(account?.blockedAppeals, memFallback?.blockedAppeals);
  const effectiveReason = account?.blockedReason || memFallback?.blockedReason || "";
  const effectiveBlockedAt = account?.blockedAt || memFallback?.blockedAt || null;
  const effectiveBlockedBy = account?.blockedBy || memFallback?.blockedBy || "";

  return {
    code: "ACCOUNT_BLOCKED",
    message: effectiveReason
      ? `Your citizen account has been blocked: ${effectiveReason}`
      : "Your citizen account has been blocked by administration due to excessive fake or invalid complaints.",
    appealToken: generateAppealToken(account._id),
    blockedCitizen: {
      _id: account._id,
      name: account.name || "Citizen",
      email: account.email || "",
      phone: account.phone || "",
      blockedReason: effectiveReason,
      blockedAt: effectiveBlockedAt,
      blockedBy: effectiveBlockedBy,
      blockedAppeals: mergedAppeals,
    },
  };
}
const normalizeRole = (r) => {
  if (!r) return "";
  const lower = String(r).toLowerCase().trim();
  if (lower === "citizen" || lower === "client") return "client";
  return lower;
};

// Seed demo users and canonical departments into MongoDB if connected
const seedDatabaseIfConnected = async () => {
  if (!getIsConnected()) return;
  try {
    // 1. Seed or find canonical departments
    const deptMap = {};
    for (const d of DEFAULT_DEPARTMENTS_DATA) {
      let deptRecord = await Department.findOne({
        departmentName: { $regex: new RegExp(`^${d.departmentName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i") },
      });
      if (!deptRecord) {
        deptRecord = await Department.create({
          _id: d._id,
          departmentName: d.departmentName,
          description: d.description,
          isActive: true,
        });
      }
      deptMap[d.departmentName] = deptRecord;
    }

    // 2. Seed or sync users with proper department ObjectId
    for (const u of DEFAULT_USERS) {
      let targetDeptId = null;
      if (u.department && deptMap[u.department]) {
        targetDeptId = deptMap[u.department]._id;
      }

      const existingUser = await User.findOne({ email: u.email });
      if (!existingUser) {
        const newUser = await User.create({
          _id: u._id,
          name: u.name,
          email: u.email,
          password: u.passwordHash,
          phone: u.phone,
          address: u.address,
          role: u.role,
          department: targetDeptId,
        });
        if (targetDeptId) {
          await Department.findByIdAndUpdate(targetDeptId, { headOfficer: newUser._id });
        }
      } else {
        // Ensure department is linked on existing user
        if (targetDeptId && (!existingUser.department || String(existingUser.department) !== String(targetDeptId))) {
          existingUser.department = targetDeptId;
          await existingUser.save();
          await Department.findByIdAndUpdate(targetDeptId, { headOfficer: existingUser._id });
        }
      }
    }
  } catch (err) {
    // ignore duplicate or background seed errors
  }
};
if (process.env.NODE_ENV !== "production") {
  setTimeout(seedDatabaseIfConnected, 2000);
}

// Register
const registerUser = async (req, res) => {
  try {
    const { name, email, password, phone, address } = req.body;

    if (typeof email !== "string" || typeof password !== "string" || typeof name !== "string") {
      return res.status(400).json({ message: "Name, email, and password are required." });
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim()) || name.trim().length < 2 || name.length > 120) {
      return res.status(400).json({ message: "Enter a valid email address and a name between 2 and 120 characters." });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ message: "Password must be between 8 and 128 characters." });
    }
    if (phone) {
      const cleanPhone = String(phone).replace(/[\s-]/g, "");
      if (!/^(?:\+91|0)?[6-9]\d{9}$/.test(cleanPhone)) {
        return res.status(400).json({ message: "Please provide a valid 10-digit mobile number." });
      }
    }
    if (address && (typeof address !== "string" || address.length < 5 || address.length > 250)) {
      return res.status(400).json({ message: "Please provide a valid address between 5 and 250 characters." });
    }

    const cleanEmail = email.trim().toLowerCase();
    const safeRole = "client";

    // 1. If MongoDB is connected, use Mongoose
    if (getIsConnected()) {
      const userExists = await User.findOne({ email: cleanEmail });
      if (userExists) {
        return res.status(400).json({ message: "User already exists with this email" });
      }

      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(password, salt);

      const user = await User.create({
        name: name ? name.trim() : cleanEmail.split("@")[0],
        email: cleanEmail,
        password: hashedPassword,
        phone: phone || "",
        address: address || "",
        role: safeRole,
        department: null,
      });

      await invalidateUserAndDeptCaches();

      return res.status(201).json({
        _id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone || "",
        address: user.address || "",
        role: user.role === "citizen" ? "client" : user.role,
        department: null,
        token: generateToken(user._id),
      });
    }

    // 2. Resilient In-Memory Fallback
    syncUsersFromDisk();
    const existing = inMemoryUsers.find((u) => u.email.toLowerCase() === cleanEmail);
    if (existing) {
      return res.status(400).json({ message: "User already exists with this email" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = {
      _id: "user_" + Date.now(),
      name: name ? name.trim() : cleanEmail.split("@")[0],
      email: cleanEmail,
      passwordHash: hashedPassword,
      phone: phone || "",
      address: address || "",
      role: safeRole,
      department: null,
    };
    inMemoryUsers.push(newUser);
    persistUsers();

    return res.status(201).json({
      _id: newUser._id,
      name: newUser.name,
      email: newUser.email,
      phone: newUser.phone || "",
      address: newUser.address || "",
      role: newUser.role,
      department: newUser.department,
      token: generateToken(newUser._id),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Login
const loginUser = async (req, res) => {
  try {
    const { email, password, role } = req.body;

    if (typeof email !== "string" || typeof password !== "string" || !email.trim() || password.length > 128) {
      return res.status(400).json({ message: "Please provide both email and password" });
    }

    const cleanEmail = email.trim().toLowerCase();

    // 1. If MongoDB is connected
    if (getIsConnected()) {
      const user = await User.findOne({ email: cleanEmail }).populate("department", "departmentName");

      if (user && (await bcrypt.compare(password, user.password))) {
        if (user.isSuspended) {
          return res.status(403).json(buildBlockedLoginResponse(user));
        }
        // Check requested role matching if specified
        if (role) {
          const reqRole = normalizeRole(role);
          const userRole = normalizeRole(user.role);
          if (reqRole && userRole && reqRole !== userRole) {
            return res.status(401).json({
              message: `This account is registered as '${user.role}'. Please use the matching portal tab.`,
            });
          }
        }

        return res.json({
          _id: user._id,
          name: user.name,
          email: user.email,
          phone: user.phone || "",
          address: user.address || "",
          role: user.role === "citizen" ? "client" : user.role,
          department: user.department ? user.department.departmentName : null,
          token: generateToken(user._id),
        });
      }
    }

    // 2. Check in-memory store (works if MongoDB is offline or for demo users)
    syncUsersFromDisk();
    const memUser = inMemoryUsers.find(
      (u) => u.email.toLowerCase() === cleanEmail
    );

    if (memUser) {
      const match = await bcrypt.compare(password, memUser.passwordHash);
      if (match) {
        if (memUser.isSuspended) {
          return res.status(403).json(buildBlockedLoginResponse(memUser));
        }
        if (role) {
          const reqRole = normalizeRole(role);
          const userRole = normalizeRole(memUser.role);
          if (reqRole && userRole && reqRole !== userRole) {
            return res.status(401).json({
              message: `This account is registered as '${memUser.role}'. Please use the matching portal tab.`,
            });
          }
        }

        // If MongoDB is now connected, migrate this fallback user to MongoDB so they have a real ObjectId
        if (getIsConnected()) {
          try {
            let dbUser = await User.findOne({ email: cleanEmail }).populate("department", "departmentName");
            if (!dbUser) {
              dbUser = await User.create({
                name: memUser.name,
                email: cleanEmail,
                password: memUser.passwordHash,
                phone: memUser.phone || "",
                address: memUser.address || "",
                role: memUser.role || "client",
                department: memUser.departmentId || null,
              });
            }
            if (dbUser.isSuspended) {
              return res.status(403).json(buildBlockedLoginResponse(dbUser));
            }
            return res.json({
              _id: dbUser._id,
              name: dbUser.name,
              email: dbUser.email,
              phone: dbUser.phone || "",
              address: dbUser.address || "",
              role: dbUser.role === "citizen" ? "client" : dbUser.role,
              department: dbUser.department?.departmentName || null,
              token: generateToken(dbUser._id),
            });
          } catch {
            // fall back to in-memory response below
          }
        }

        return res.json({
          _id: memUser._id,
          name: memUser.name,
          email: memUser.email,
          phone: memUser.phone || "",
          address: memUser.address || "",
          role: memUser.role,
          department: memUser.department || null,
          preferredLanguage: memUser.preferredLanguage || "en",
          notificationPreferences: memUser.notificationPreferences || {},
          privacySettings: memUser.privacySettings || {},
          token: generateToken(memUser._id),
        });
      }
    }

    return res.status(401).json({
      message: "Invalid email or password. Check credentials or try one of the demo logins.",
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get Profile
const getUserProfile = async (req, res) => {
  try {
    if (getIsConnected()) {
      const user = await User.findById(req.user._id).select("-password").populate("department", "departmentName");
      if (user) {
        const plain = user.toObject();
        plain.department = plain.department?.departmentName || plain.department || null;
        return res.json(plain);
      }
    }
    syncUsersFromDisk();
    const memUser = inMemoryUsers.find((u) => String(u._id) === String(req.user._id));
    if (memUser) {
      const { passwordHash, ...rest } = memUser;
      return res.json(rest);
    }
    res.status(404).json({ message: "User not found" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Update Profile
const updateUserProfile = async (req, res) => {
  try {
    const { name, phone, address, preferredLanguage, notificationPreferences, privacySettings } = req.body;

    if (getIsConnected()) {
      const user = await User.findById(req.user._id).populate("department", "departmentName");
      if (user) {
        if (name && user.role !== "officer") user.name = name.trim();
        if (phone !== undefined) user.phone = phone.trim();
        if (address !== undefined) user.address = address.trim();
        if (preferredLanguage && ["en", "hi", "pa", "bn", "ta", "te", "mr", "gu"].includes(preferredLanguage)) {
          user.preferredLanguage = preferredLanguage;
        }
        if (notificationPreferences && typeof notificationPreferences === "object") {
          user.notificationPreferences = { ...(user.notificationPreferences || {}), ...notificationPreferences };
        }
        if (privacySettings && typeof privacySettings === "object") {
          user.privacySettings = { ...(user.privacySettings || {}), ...privacySettings };
        }
        const updated = await user.save();
        await invalidateUserAndDeptCaches();

        return res.json({
          _id: updated._id,
          name: updated.name,
          email: updated.email,
          phone: updated.phone,
          address: updated.address,
          role: updated.role === "citizen" ? "client" : updated.role,
          department: updated.department ? updated.department.departmentName || updated.department : null,
          preferredLanguage: updated.preferredLanguage || "en",
          notificationPreferences: updated.notificationPreferences || {},
          privacySettings: updated.privacySettings || {},
          token: generateToken(updated._id),
        });
      }
    }

    syncUsersFromDisk();
    const memUser = inMemoryUsers.find((u) => String(u._id) === String(req.user._id));
    if (memUser) {
      if (name && memUser.role !== "officer") memUser.name = name.trim();
      if (phone !== undefined) memUser.phone = phone.trim();
      if (address !== undefined) memUser.address = address.trim();
      if (preferredLanguage && ["en", "hi", "pa", "bn", "ta", "te", "mr", "gu"].includes(preferredLanguage)) {
        memUser.preferredLanguage = preferredLanguage;
      }
      if (notificationPreferences && typeof notificationPreferences === "object") {
        memUser.notificationPreferences = {
          ...(memUser.notificationPreferences || {}),
          ...notificationPreferences,
        };
      }
      if (privacySettings && typeof privacySettings === "object") {
        memUser.privacySettings = {
          ...(memUser.privacySettings || {}),
          ...privacySettings,
        };
      }
      persistUsers();

      return res.json({
        _id: memUser._id,
        name: memUser.name,
        email: memUser.email,
        phone: memUser.phone,
        address: memUser.address,
        role: memUser.role,
        department: memUser.department || null,
        preferredLanguage: memUser.preferredLanguage || "en",
        notificationPreferences: memUser.notificationPreferences || {},
        privacySettings: memUser.privacySettings || {},
        token: generateToken(memUser._id),
      });
    }

    res.status(404).json({ message: "User not found" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Change Password
const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: "Current password and new password are required" });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ message: "New password must be at least 6 characters long" });
    }

    if (getIsConnected()) {
      const user = await User.findById(req.user._id);
      if (user) {
        const isMatch = await bcrypt.compare(currentPassword, user.password);
        if (!isMatch) {
          return res.status(400).json({ message: "Current password does not match records" });
        }
        user.password = await bcrypt.hash(newPassword, 10);
        await user.save();
        return res.json({ message: "Password updated successfully" });
      }
    }

    syncUsersFromDisk();
    const memUser = inMemoryUsers.find((u) => String(u._id) === String(req.user._id));
    if (memUser) {
      const isMatch = await bcrypt.compare(currentPassword, memUser.passwordHash);
      if (!isMatch) {
        return res.status(400).json({ message: "Current password does not match records" });
      }
      memUser.passwordHash = await bcrypt.hash(newPassword, 10);
      persistUsers();
      return res.json({ message: "Password updated successfully" });
    }

    res.status(404).json({ message: "User not found" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Forgot Password - Request 6-digit OTP
const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({ message: "Please provide a valid email address." });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      return res.status(400).json({ message: "Please provide a valid email address format." });
    }

    // Generate 6-digit numeric OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 mins expiry

    let userFound = false;
    let userName = "";
    let dbUser = null;

    // 1. If MongoDB is connected
    if (getIsConnected()) {
      const user = await User.findOne({ email: cleanEmail });
      if (user) {
        userFound = true;
        userName = user.name || "";
        dbUser = user;
        user.resetPasswordOtp = otp;
        user.resetPasswordExpires = expiresAt;
        await user.save();
      }
    }

    // 2. Check inMemoryUsers fallback
    syncUsersFromDisk();
    const memUser = inMemoryUsers.find((u) => u.email.toLowerCase() === cleanEmail);
    if (memUser) {
      userFound = true;
      if (!userName) userName = memUser.name || "";
      memUser.resetPasswordOtp = otp;
      memUser.resetPasswordExpires = expiresAt;
      persistUsers();
    }

    if (!userFound) {
      return res.status(404).json({
        message: "No registered account found with this email address.",
      });
    }

    const clearPendingOtp = async () => {
      if (dbUser) {
        dbUser.resetPasswordOtp = null;
        dbUser.resetPasswordExpires = null;
        await dbUser.save();
      }
      if (memUser) {
        memUser.resetPasswordOtp = null;
        memUser.resetPasswordExpires = null;
        persistUsers();
      }
    };

    try {
      const emailResult = await sendPasswordResetEmail({
        to: cleanEmail,
        otp,
        name: userName,
      });

      if (!emailResult.sent) {
        if (process.env.ALLOW_DEMO_OTP === "true") {
          return res.status(200).json({
            success: true,
            message: "A 6-digit verification code has been generated.",
            email: cleanEmail,
            otp,
            expiresInMinutes: 15,
          });
        }
        await clearPendingOtp();
        return res.status(503).json({
          message: "Email service is not configured. Set SMTP_USER and SMTP_PASS (Gmail App Password) or RESEND_API_KEY in backend/.env.",
        });
      }

      return res.status(200).json({
        success: true,
        message: "A 6-digit verification code has been sent to your email.",
        email: cleanEmail,
        expiresInMinutes: 15,
      });
    } catch (emailErr) {
      await clearPendingOtp();
      console.error("[AUTH] Failed to send password reset email:", emailErr.message);
      return res.status(502).json({
        message:
          process.env.NODE_ENV === "production"
            ? "Could not send verification email right now. Please try again shortly."
            : `Failed to send verification email: ${emailErr.message}`,
      });
    }
  } catch (error) {
    return res.status(500).json({ message: error.message || "Failed to process password reset request." });
  }
};

// Reset Password - Verify OTP & Update Password
const resetPassword = async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;

    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({ message: "Email is required." });
    }
    if (!otp || typeof otp !== "string" || !otp.trim()) {
      return res.status(400).json({ message: "Verification code (OTP) is required." });
    }
    if (!newPassword || typeof newPassword !== "string" || newPassword.length < 6 || newPassword.length > 128) {
      return res.status(400).json({ message: "New password must be between 6 and 128 characters long." });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = String(otp).trim();
    let userFound = false;
    let passwordUpdated = false;

    // 1. Check MongoDB
    if (getIsConnected()) {
      const user = await User.findOne({ email: cleanEmail });
      if (user) {
        userFound = true;
        if (!user.resetPasswordOtp || !user.resetPasswordExpires) {
          return res.status(400).json({
            message: "No active password reset request found. Please request a new code.",
          });
        }
        if (new Date() > new Date(user.resetPasswordExpires)) {
          user.resetPasswordOtp = null;
          user.resetPasswordExpires = null;
          await user.save();
          return res.status(400).json({
            message: "Verification code has expired. Please request a new one.",
          });
        }
        if (user.resetPasswordOtp !== cleanOtp) {
          return res.status(400).json({
            message: "Invalid verification code. Please check and try again.",
          });
        }

        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(newPassword, salt);
        user.resetPasswordOtp = null;
        user.resetPasswordExpires = null;
        await user.save();
        passwordUpdated = true;
      }
    }

    // 2. Fallback / Sync inMemoryUsers
    syncUsersFromDisk();
    const memUser = inMemoryUsers.find((u) => u.email.toLowerCase() === cleanEmail);
    if (memUser) {
      userFound = true;
      if (!passwordUpdated) {
        if (!memUser.resetPasswordOtp || !memUser.resetPasswordExpires) {
          return res.status(400).json({
            message: "No active password reset request found. Please request a new code.",
          });
        }
        if (new Date() > new Date(memUser.resetPasswordExpires)) {
          memUser.resetPasswordOtp = null;
          memUser.resetPasswordExpires = null;
          persistUsers();
          return res.status(400).json({
            message: "Verification code has expired. Please request a new one.",
          });
        }
        if (memUser.resetPasswordOtp !== cleanOtp) {
          return res.status(400).json({
            message: "Invalid verification code. Please check and try again.",
          });
        }
      }
      memUser.passwordHash = await bcrypt.hash(newPassword, 10);
      memUser.resetPasswordOtp = null;
      memUser.resetPasswordExpires = null;
      persistUsers();
      passwordUpdated = true;
    }

    if (!userFound) {
      return res.status(404).json({ message: "No registered account found with this email address." });
    }

    if (!passwordUpdated) {
      return res.status(400).json({ message: "Unable to update password. Please try again." });
    }

    return res.status(200).json({
      success: true,
      message: "Password reset successful! You can now log in with your new password.",
    });
  } catch (error) {
    return res.status(500).json({ message: error.message || "Failed to reset password." });
  }
};

// Extract & verify appeal token from Authorization / x-appeal-token / query or body
function extractAppealDecoded(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const rawToken =
    req.headers?.["x-appeal-token"] ||
    bearer ||
    req.body?.appealToken ||
    req.query?.appealToken ||
    "";
  return verifyAppealToken(rawToken);
}

// Get live blocked status & appeals for the currently verified blocked citizen
const getBlockedStatus = async (req, res) => {
  try {
    const decoded = extractAppealDecoded(req);
    if (!decoded) {
      return res.status(200).json({ isBlocked: false });
    }

    const uid = String(decoded.id);
    syncUsersFromDisk();
    let account = null;

    if (getIsConnected()) {
      try {
        account = await User.findById(uid).select("-password").lean();
      } catch {
        account = null;
      }
    }

    const memFallback = inMemoryUsers.find(
      (u) =>
        String(u._id) === uid ||
        (account?.email && u.email?.toLowerCase() === account.email.toLowerCase())
    ) || null;

    if (!account) {
      account = memFallback;
    }

    if (!account || normalizeRole(account.role) !== "client" || !account.isSuspended) {
      return res.status(200).json({ isBlocked: false });
    }

    const mergedAppeals = mergeAppealLists(account.blockedAppeals, memFallback?.blockedAppeals);
    const effectiveReason = account.blockedReason || memFallback?.blockedReason || "";
    const effectiveBlockedAt = account.blockedAt || memFallback?.blockedAt || null;
    const effectiveBlockedBy = account.blockedBy || memFallback?.blockedBy || "";

    return res.status(200).json({
      isBlocked: true,
      blockedCitizen: {
        _id: account._id,
        name: account.name || "Citizen",
        email: account.email || "",
        phone: account.phone || "",
        blockedReason: effectiveReason,
        blockedAt: effectiveBlockedAt,
        blockedBy: effectiveBlockedBy,
        blockedAppeals: mergedAppeals,
      },
    });
  } catch (error) {
    return res.status(500).json({ message: error.message || "Failed to check blocked status." });
  }
};

// Blocked citizen submits an appeal / contact message to Admin from the Home page
const submitBlockedAppeal = async (req, res) => {
  try {
    const decoded = extractAppealDecoded(req);
    if (!decoded) {
      return res.status(401).json({
        message: "Verification expired. Please attempt Citizen Login again to verify your blocked account.",
      });
    }

    const { subject, message, contactPhone } = req.body || {};
    const cleanMessage = typeof message === "string" ? message.trim() : "";
    const cleanSubject =
      typeof subject === "string" && subject.trim()
        ? subject.trim().slice(0, 120)
        : "Account Unblock Request";
    const cleanPhone = typeof contactPhone === "string" ? contactPhone.trim().slice(0, 30) : "";

    if (cleanMessage.length < 2) {
      return res.status(400).json({ message: "Please type a message (at least 2 characters)." });
    }
    if (cleanMessage.length > 1000) {
      return res.status(400).json({ message: "Message must be 1000 characters or fewer." });
    }

    const uid = String(decoded.id);
    const appealEntry = {
      _id: `appeal_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      sender: "citizen",
      subject: cleanSubject,
      message: cleanMessage,
      contactPhone: cleanPhone,
      status: "Pending",
      adminReply: "",
      createdAt: new Date().toISOString(),
      reviewedAt: null,
    };

    let updatedAppeals = [];
    let citizenName = "Citizen";
    let citizenId = uid;

    if (getIsConnected()) {
      const userDoc = await User.findById(uid).lean();
      if (!userDoc) {
        return res.status(404).json({ message: "Account not found." });
      }
      if (normalizeRole(userDoc.role) !== "client") {
        return res.status(403).json({ message: "Only blocked citizen accounts can submit an unblock appeal here." });
      }
      if (!userDoc.isSuspended) {
        return res.status(400).json({ message: "Your account is active and not blocked. You can log in normally." });
      }

      syncUsersFromDisk();
      const memMatch = inMemoryUsers.find(
        (u) =>
          String(u._id) === String(userDoc._id) ||
          (userDoc.email && u.email?.toLowerCase() === userDoc.email.toLowerCase())
      );
      const existingAppeals = mergeAppealLists(userDoc.blockedAppeals, memMatch?.blockedAppeals);
      const pendingCount = existingAppeals.filter((a) => a.status === "Pending").length;
      if (pendingCount >= 15) {
        return res.status(429).json({
          message: "You have reached 15 unread appeal messages. Please wait for an administrator reply.",
        });
      }

      const nextAppeals = [appealEntry, ...existingAppeals];
      await User.findByIdAndUpdate(
        userDoc._id,
        { $set: { blockedAppeals: nextAppeals } },
        { new: true, strict: false }
      );
      updatedAppeals = nextAppeals;
      citizenName = userDoc.name || "Citizen";
      citizenId = userDoc._id;

      // Keep inMemoryUsers synced if present
      if (memMatch) {
        memMatch.blockedAppeals = [...updatedAppeals];
        persistUsers();
      }
    } else {
      syncUsersFromDisk();
      const memUser = inMemoryUsers.find((u) => String(u._id) === uid);
      if (!memUser) {
        return res.status(404).json({ message: "Account not found." });
      }
      if (normalizeRole(memUser.role) !== "client") {
        return res.status(403).json({ message: "Only blocked citizen accounts can submit an unblock appeal here." });
      }
      if (!memUser.isSuspended) {
        return res.status(400).json({ message: "Your account is active and not blocked. You can log in normally." });
      }

      const existingAppeals = Array.isArray(memUser.blockedAppeals) ? memUser.blockedAppeals : [];
      const pendingCount = existingAppeals.filter((a) => a.status === "Pending").length;
      if (pendingCount >= 15) {
        return res.status(429).json({
          message: "You have reached 15 unread appeal messages. Please wait for an administrator reply.",
        });
      }

      memUser.blockedAppeals = [appealEntry, ...existingAppeals];
      persistUsers();
      updatedAppeals = memUser.blockedAppeals;
      citizenName = memUser.name || "Citizen";
      citizenId = memUser._id;
    }

    await invalidateUserAndDeptCaches();

    // Notify admins immediately
    try {
      if (getIsConnected()) {
        const admins = await User.find({ role: "admin" }).select("_id").lean();
        for (const adm of admins) {
          await createNotification({
            userId: adm._id,
            message: `Blocked citizen ${citizenName} sent an appeal message: "${cleanSubject}". View in Admin Users section.`,
            type: "System",
          });
        }
      } else {
        for (const adm of inMemoryUsers.filter((u) => u.role === "admin")) {
          await createNotification({
            userId: adm._id,
            message: `Blocked citizen ${citizenName} sent an appeal message: "${cleanSubject}". View in Admin Users section.`,
            type: "System",
          });
        }
      }
    } catch {
      // non-fatal notification failure
    }

    return res.status(201).json({
      message: "Your appeal message has been sent to the administrator.",
      appeal: appealEntry,
      blockedAppeals: updatedAppeals,
      citizenId,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message || "Failed to submit appeal message." });
  }
};

module.exports = {
  registerUser,
  loginUser,
  getUserProfile,
  updateUserProfile,
  changePassword,
  forgotPassword,
  resetPassword,
  getBlockedStatus,
  submitBlockedAppeal,
  inMemoryUsers,
  persistUsers,
  syncUsersFromDisk,
  mergeAppealLists,
};
