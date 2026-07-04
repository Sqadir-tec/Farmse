/* =========================================================
   FARMSE APP - MAIN SCRIPT
   Handles Firebase, Auth, Products, Cart, Checkout,
   Admin Dashboard, Orders, and SPA navigation.
========================================================= */

/* =========================================================
   FIREBASE IMPORTS
========================================================= */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";

import {
  getFirestore,
  collection,
  getDocs,
  addDoc,
  serverTimestamp,
  getDoc,
  doc,
  updateDoc,
  query,
  orderBy,
  setDoc,
  where
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

/* =========================================================
   FIREBASE CONFIG
========================================================= */
const firebaseConfig = {
  apiKey: "AIzaSyBgb6HRyYmNXOqfhMBCmGc3gs1fLcOiEP0",
  authDomain: "farmse-7a15e.firebaseapp.com",
  projectId: "farmse-7a15e",
  storageBucket: "farmse-7a15e.firebasestorage.app",
  messagingSenderId: "516731359992",
  appId: "1:516731359992:web:ae39d40b71613c8fcb610d"
};

const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp);
const auth = getAuth(firebaseApp);

/* =========================================================
   BACKEND API
========================================================= */
const API_BASE_URL = "http://localhost:3000";

/* =========================================================
   GLOBAL APP STATE
========================================================= */
const appContainer = document.getElementById("app");

let products = [];
let adminProducts = [];
let adminOrders = [];

let cart = [];
let activeCategory = "All";
let currentPage = "shop";
let currentUserId = null;

/* =========================================================
   MESSAGE HELPERS
========================================================= */
function showFormMessage(elementId, message, type = "error") {
  const box = document.getElementById(elementId);
  if (!box) return;

  if (!message) {
    box.textContent = "";
    box.className = "";
    box.style.display = "none";
    return;
  }

  box.textContent = message;
  box.className = type;
  box.style.display = "block";
}

function showRegisterMessage(message, type = "error") {
  showFormMessage("register-message", message, type);
}

function showLoginMessage(message, type = "error") {
  showFormMessage("login-message", message, type);
}

function showCheckoutMessage(message, type = "error") {
  showFormMessage("checkout-message", message, type);
}
window.increaseQty = function (productId) {
  const input = document.getElementById(`qty-${productId}`);
  if (!input) return;

  input.value = Number(input.value) + 1;
};

window.decreaseQty = function (productId) {
  const input = document.getElementById(`qty-${productId}`);
  if (!input) return;

  const current = Number(input.value);

  if (current > 1) {
    input.value = current - 1;
  }
};
/* =========================================================
   AUTH STATE LISTENER
   - Updates header user area
   - Shows/hides admin button
   - Loads correct cart for guest/customer/admin
   - Updates bottom navigation
========================================================= */
onAuthStateChanged(auth, async (user) => {
  const userArea = document.getElementById("user-area");
  const adminBtn = document.getElementById("admin-btn");
  const cartIcon = document.getElementById("cart-icon");

  // -------------------- GUEST USER --------------------
  if (!user) {
    currentUserId = null;
    cart = JSON.parse(localStorage.getItem("cart")) || [];

    document.body.classList.remove("admin-user", "customer-user");
    const trackBtn = document.getElementById("track-btn");
    if (trackBtn) trackBtn.style.display = "inline-flex";
    if (adminBtn) adminBtn.style.display = "none";
    if (cartIcon) cartIcon.style.display = "flex";
    
    if (userArea) {
      userArea.innerHTML = `
        <button onclick="navigate('login')">Login</button>
        <button onclick="navigate('register')">Register</button>
      `;
    }

    renderCart();
    updateCartUI();
    renderBottomNav("guest");
    return;
  }

  // -------------------- LOGGED-IN USER --------------------
  try {
    const userDocRef = doc(db, "users", user.uid);
    const userSnapshot = await getDoc(userDocRef);
    const trackBtn = document.getElementById("track-btn");
    if (trackBtn) trackBtn.style.display = "none";
    // User exists in Firebase Auth but not in users collection
    if (!userSnapshot.exists()) {
      currentUserId = user.uid;
      cart = JSON.parse(localStorage.getItem("cart")) || [];

      document.body.classList.remove("admin-user", "customer-user");

      if (adminBtn) adminBtn.style.display = "none";
      if (cartIcon) cartIcon.style.display = "flex";

      if (userArea) {
        userArea.innerHTML = `
          <button onclick="logoutUser()">Logout</button>
        `;
      }

      renderCart();
      updateCartUI();
      renderBottomNav("guest");
      return;
    }

    const userData = userSnapshot.data();
    const isAdmin = userData.role === "admin";

    document.body.classList.toggle("admin-user", isAdmin);
    document.body.classList.toggle("customer-user", !isAdmin);

    // -------------------- ADMIN USER --------------------
    if (isAdmin) {
      currentUserId = null;
      cart = [];
      const trackBtn = document.getElementById("track-btn");
      if (trackBtn) trackBtn.style.display = "none";
      if (adminBtn) adminBtn.style.display = "inline-flex";
      if (cartIcon) cartIcon.style.display = "none";

      if (userArea) {
        userArea.innerHTML = `
          <span>👤 ${userData.name || "Admin"}</span>
          <button onclick="logoutUser()">Logout</button>
        `;
      }

      renderCart();
      updateCartUI();
      renderBottomNav("admin");
      return;
    }

    // -------------------- CUSTOMER USER --------------------
    currentUserId = user.uid;

    const savedCart = localStorage.getItem(`cart_${user.uid}`);
    cart = savedCart ? JSON.parse(savedCart) : [];

    if (adminBtn) adminBtn.style.display = "none";
    if (cartIcon) cartIcon.style.display = "flex";

    if (userArea) {
      userArea.innerHTML = `
        <span>👤 ${userData.name || "User"}</span>
        <button onclick="navigate('orders')">My Orders</button>
        <button onclick="logoutUser()">Logout</button>
      `;
    }

    renderCart();
    updateCartUI();
    renderBottomNav("customer");

  } catch (error) {
    console.error("Auth state error:", error);
  }
});
/* =========================================================
   MOBILE BOTTOM NAVIGATION
========================================================= */
function renderBottomNav(role = "guest") {
  const nav = document.getElementById("bottom-nav");
  if (!nav) return;

  const homeActive = currentPage === "shop" ? "active" : "";
  const trackActive = currentPage === "track" ? "active" : "";
  const ordersActive = currentPage === "orders" ? "active" : "";
  const adminActive = currentPage === "admin" ? "active" : "";
  const loginActive =
    currentPage === "login" || currentPage === "register" ? "active" : "";

  if (role === "admin") {
    nav.innerHTML = `
      <button class="${homeActive}" onclick="navigate('shop')">
        🏠<span>Home</span>
      </button>

      <button class="${adminActive}" onclick="navigate('admin')">
        📊<span>Admin</span>
      </button>

      <button onclick="logoutUser()">
        🚪<span>Logout</span>
      </button>
    `;
    return;
  }

 if (role === "customer") {
  nav.innerHTML = `
    <button class="${homeActive}" onclick="navigate('shop')">
      🏠<span>Home</span>
    </button>

    <button onclick="openCart()" class="bottom-cart-btn">
      <span class="bottom-icon">🛒</span>
      <span class="bottom-label">Cart</span>
      <span class="bottom-cart-count">0</span>
    </button>

    <button class="${ordersActive}" onclick="navigate('orders')">
      📦<span>Orders</span>
    </button>

    <button onclick="logoutUser()">
      🚪<span>Logout</span>
    </button>
  `;

  updateCartUI();
  return;
}
  nav.innerHTML = `
    <button class="${homeActive}" onclick="navigate('shop')">
      🏠<span>Home</span>
    </button>

    <button class="${trackActive}" onclick="navigate('track')">
      🔍<span>Track</span>
    </button>

    <button onclick="openCart()" class="bottom-cart-btn">
      <span class="bottom-icon">🛒</span>
      <span class="bottom-label">Cart</span>
      <span class="bottom-cart-count">0</span>
    </button>

    <button class="${loginActive}" onclick="navigate('login')">
      👤<span>Login</span>
    </button>
  `;

  updateCartUI();
}

/* =========================================================
   SCROLL TO PRODUCT SECTION
========================================================= */
window.scrollToProducts = function () {
  const section = document.getElementById("products-section");
  if (!section) return;

  section.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
};
/* =========================================================
   LOAD PRODUCTS FROM FIRESTORE
========================================================= */
async function loadProductsFromFirebase() {
  try {
    const snapshot = await getDocs(collection(db, "products"));

    products = snapshot.docs.map((productDoc) => ({
      id: productDoc.id,
      ...productDoc.data()
    }));

    filterAndDisplayProducts();

  } catch (error) {
    console.error("Error loading products:", error);
  }
}
function displayFilteredProducts(productList) {
  const container = document.getElementById("product-list");
  if (!container) return;

  container.innerHTML = "";

  if (productList.length === 0) {
    container.innerHTML = `<p>No products found.</p>`;
    return;
  }

  productList.forEach((product) => {
    const card = document.createElement("div");
    card.className = "product-card";

    const stock = Number(product.stock ?? 0);
    const price = Number(product.price || 0);
    const outOfStock = stock <= 0 || product.isActive === false;

    let stockBadge = "";

    if (outOfStock) {
      stockBadge = `
        <div class="stock-badge out-stock">
          🔴 Currently Unavailable
        </div>
      `;
    } else if (stock <= 10) {
      stockBadge = `
        <div class="stock-badge low-stock">
          🟡 Limited Stock
        </div>
      `;
    } else {
      stockBadge = `
        <div class="stock-badge in-stock">
          🟢 Available Today
        </div>
      `;
    }

    card.innerHTML = `
      <img
        src="${product.image || "images/placeholder-product.jpg"}"
        alt="${product.name || "Product"}"
      />

      <h3>${product.name || "Unnamed Product"}</h3>

      <p>${product.description || ""}</p>

      <p class="price">
        <strong>SR ${price.toFixed(2)}</strong>
      </p>

      ${stockBadge}

      <div class="qty-row">
        <span class="qty-label">Qty</span>

        <div class="qty-selector">
          <button
            class="qty-btn"
            onclick="decreaseQty('${product.id}')"
            ${outOfStock ? "disabled" : ""}
          >
            −
          </button>

          <input
            id="qty-${product.id}"
            type="number"
            value="1"
            min="1"
            max="99"
            readonly
            ${outOfStock ? "disabled" : ""}
          />
          

          <button
            class="qty-btn"
            onclick="increaseQty('${product.id}')"
            ${outOfStock ? "disabled" : ""}
          >
            +
          </button>
        </div>
      </div>

      <button
        onclick="addToCart('${product.id}')"
        ${outOfStock ? "disabled" : ""}
      >
        ${outOfStock ? "Out of Stock" : "Add to Cart"}
      </button>
    `;

    container.appendChild(card);
  });
}

/* =========================================================
   FILTER PRODUCTS BY CATEGORY AND SEARCH
========================================================= */
function filterAndDisplayProducts() {
  const searchBar = document.getElementById("search-bar");
  const searchTerm = searchBar ? searchBar.value.toLowerCase().trim() : "";

  const filteredProducts = products.filter((product) => {
    const name = product.name?.toLowerCase() || "";
    const category = product.category || "";

    const matchesCategory =
      activeCategory === "All" || category === activeCategory;

    const matchesSearch = name.includes(searchTerm);

    return matchesCategory && matchesSearch;
  });

  displayFilteredProducts(filteredProducts);
} 
window.filterAndDisplayProducts = filterAndDisplayProducts;

/* =========================================================
   CATEGORY FILTER HANDLER
========================================================= */
function filterByCategory(category) {
  activeCategory = category;

  document.querySelectorAll("#category-nav button").forEach((button) => {
    button.classList.remove("active");

    if (button.textContent.trim() === category) {
      button.classList.add("active");
    }
  });

  filterAndDisplayProducts();
}

window.filterByCategory = filterByCategory;
/* =========================================================
   CART: ADD ITEM
========================================================= */
function addToCart(productId) {
  const product = products.find((item) => item.id === productId);
  if (!product) return;

  const qtyInput = document.getElementById(`qty-${productId}`);
  const quantity = parseInt(qtyInput?.value, 10) || 1;

  const existingItem = cart.find((item) => item.id === productId);

  if (existingItem) {
    existingItem.quantity += quantity;
  } else {
    cart.push({
      ...product,
      quantity
    });
  }

  renderCart();
  syncCart();
}

window.addToCart = addToCart;

/* =========================================================
   CART: CHANGE ITEM QUANTITY
========================================================= */
function changeQuantity(productId, changeBy) {
  const item = cart.find((cartItem) => cartItem.id === productId);
  if (!item) return;

  item.quantity += changeBy;

  if (item.quantity <= 0) {
    cart = cart.filter((cartItem) => cartItem.id !== productId);
  }

  renderCart();
  syncCart();
}

window.changeQuantity = changeQuantity;

/* =========================================================
   CART: REMOVE ITEM
========================================================= */
function removeFromCart(productId) {
  cart = cart.filter((item) => item.id !== productId);

  renderCart();
  syncCart();
}

window.removeFromCart = removeFromCart;

/* =========================================================
   CART: RENDER CART DRAWER
========================================================= */
function renderCart() {
  const container = document.getElementById("cart");
  const totalEl = document.getElementById("total");

  if (!container) return;

  container.innerHTML = "";

  let total = 0;

  if (cart.length === 0) {
    container.innerHTML = `<p class="empty-cart">Your cart is empty.</p>`;
  }

  cart.forEach((item) => {
    const price = Number(item.price || 0);
    const subtotal = price * item.quantity;

    total += subtotal;

    const div = document.createElement("div");
    div.className = "cart-item";

    div.innerHTML = `
      <span>${item.name} - SR ${price.toFixed(2)}</span>

      <div>
        <button onclick="changeQuantity('${item.id}', -1)">➖</button>
        <span>${item.quantity}</span>
        <button onclick="changeQuantity('${item.id}', 1)">➕</button>
        <button onclick="removeFromCart('${item.id}')">🗑️</button>
      </div>

      <p>Subtotal: SR ${subtotal.toFixed(2)}</p>
    `;

    container.appendChild(div);
  });

  if (totalEl) {
    totalEl.textContent = total.toFixed(2);
  }

  saveCartToStorage();
  updateCartUI();
}

/* =========================================================
   CART: SAVE CART TO CORRECT STORAGE
========================================================= */
function saveCartToStorage() {
  if (currentUserId) {
    localStorage.setItem(`cart_${currentUserId}`, JSON.stringify(cart));
  } else {
    localStorage.setItem("cart", JSON.stringify(cart));
  }
}

/* =========================================================
   CART: SYNC CART
========================================================= */
function syncCart() {
  saveCartToStorage();
  updateCartUI();
}

/* =========================================================
   CART: UPDATE HEADER AND BOTTOM BADGES
========================================================= */
function updateCartUI() {
  const count = cart.reduce((sum, item) => sum + Number(item.quantity || 0), 0);

  const headerBadge = document.getElementById("cart-count-header");
  const bottomBadge = document.querySelector(".bottom-cart-count");

  [headerBadge, bottomBadge].forEach((badge) => {
    if (!badge) return;

    if (count > 0) {
      badge.textContent = count;
      badge.style.display = "flex";
    } else {
      badge.textContent = "0";
      badge.style.display = "none";
    }
  });
}

/* =========================================================
   CART: OPEN / CLOSE DRAWER
========================================================= */
window.openCart = function () {
  const drawer = document.getElementById("cart-drawer");
  const overlay = document.getElementById("cart-overlay");

  if (drawer) drawer.classList.add("open");
  if (overlay) overlay.classList.add("show");
};

function closeCart() {
  const drawer = document.getElementById("cart-drawer");
  const overlay = document.getElementById("cart-overlay");

  if (drawer) drawer.classList.remove("open");
  if (overlay) overlay.classList.remove("show");
}
/* =========================================================
   SPA VIEW: SHOP
========================================================= */
function shopView() {
  return `
    <div id="products-section">
      <input
        type="text"
        id="search-bar"
        placeholder="Search products..."
        oninput="filterAndDisplayProducts()"
      />

      <nav id="category-nav">
        <button class="active" onclick="filterByCategory('All')">All</button>
        <button onclick="filterByCategory('Dairy')">Dairy</button>
        <button onclick="filterByCategory('Meat')">Meat</button>
        <button onclick="filterByCategory('Vegetables')">Vegetables</button>
        <button onclick="filterByCategory('Honey')">Honey</button>
      </nav>

      <section id="product-list" class="product-list"></section>
    </div>
  `;
}

/* =========================================================
   SPA VIEW: TRACK ORDER
========================================================= */
function trackView() {
  return `
    <form onsubmit="event.preventDefault(); trackOrder();">
      <h2>Track Your Order</h2>

      <input id="track-id" placeholder="Enter Order ID" />

      <input
        id="track-phone"
        placeholder="Enter phone number used in order"
      />

      <button type="submit">Track</button>
    </form>

    <div id="track-result" style="margin-top:12px; min-height:24px;"></div>
  `;
}

/* =========================================================
   SPA VIEW: LOGIN
========================================================= */
function loginView() {
  return `
    <div class="login-container">
      <div class="login-card">
        <form onsubmit="event.preventDefault(); loginUser();">
          <h2>Login</h2>

          <div id="login-message"></div>

          <input
            type="email"
            id="login-email"
            placeholder="Email"
          />

          <input
            type="password"
            id="login-password"
            placeholder="Password"
          />

          <button type="submit">Login</button>

          <p class="forgot-password-link" onclick="forgotPassword()">
            Forgot Password?
          </p>
        </form>
      </div>
    </div>
  `;
}

/* =========================================================
   SPA VIEW: REGISTER
========================================================= */
function registerView() {
  return `
    <div class="login-container">
      <div class="login-card">
        <form onsubmit="event.preventDefault(); registerUser();">
          <h2>Register</h2>

          <div id="register-message"></div>

          <input
            type="text"
            id="register-name"
            placeholder="Full Name"
          />

          <input
            type="email"
            id="register-email"
            placeholder="Email"
          />

          <input
            type="password"
            id="register-password"
            placeholder="Password"
          />

          <button type="submit">Register</button>
        </form>
      </div>
    </div>
  `;
}

/* =========================================================
   SPA VIEW: MY ORDERS
========================================================= */
function myOrdersView() {
  return `
    <h2>My Orders</h2>
    <div id="my-orders-container">Loading...</div>
  `;
}
/* =========================================================
   REGISTER USER
========================================================= */
window.registerUser = async function () {
  const name = document.getElementById("register-name")?.value.trim();
  const email = document.getElementById("register-email")?.value.trim();
  const password = document.getElementById("register-password")?.value;
  const registerBtn = document.querySelector("#app .login-card button");

  if (!name || !email || !password) {
    showRegisterMessage("Please fill all fields.");
    return;
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const strongPassword = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

  if (!emailPattern.test(email)) {
    showRegisterMessage("Please enter a valid email address.");
    return;
  }

  if (!strongPassword.test(password)) {
    showRegisterMessage(
      "Password must be at least 8 characters and include uppercase, lowercase, and a number."
    );
    return;
  }

  try {
    if (registerBtn) {
      registerBtn.disabled = true;
      registerBtn.textContent = "Creating Account...";
    }

    const userCredential = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

    const user = userCredential.user;

    await setDoc(doc(db, "users", user.uid), {
      uid: user.uid,
      name,
      email,
      role: "customer",
      createdAt: serverTimestamp()
    });

    await signOut(auth);

    showRegisterMessage(
      "Registration successful! Redirecting to login...",
      "success"
    );

    setTimeout(() => {
      navigate("login");
    }, 1200);

  } catch (error) {
    console.error("Registration error:", error);

    if (registerBtn) {
      registerBtn.disabled = false;
      registerBtn.textContent = "Register";
    }

    switch (error.code) {
      case "auth/email-already-in-use":
        showRegisterMessage("This email is already registered.");
        break;
      case "auth/invalid-email":
        showRegisterMessage("Invalid email format.");
        break;
      case "auth/weak-password":
        showRegisterMessage("Password is too weak.");
        break;
      case "auth/network-request-failed":
        showRegisterMessage("Network problem. Try again.");
        break;
      case "auth/too-many-requests":
        showRegisterMessage("Too many attempts. Please try again later.");
        break;
      default:
        showRegisterMessage(error.message);
    }
  }
};

/* =========================================================
   LOGIN USER
========================================================= */
window.loginUser = async function () {
  const email = document.getElementById("login-email")?.value.trim();
  const password = document.getElementById("login-password")?.value;
  const loginBtn = document.querySelector("#app .login-card button");

  if (!email || !password) {
    showLoginMessage("Please enter email and password.");
    return;
  }

  try {
    if (loginBtn) {
      loginBtn.disabled = true;
      loginBtn.textContent = "Logging in...";
    }

    const userCredential = await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    const user = userCredential.user;
    const userSnapshot = await getDoc(doc(db, "users", user.uid));

    if (!userSnapshot.exists()) {
      showLoginMessage("User profile not found.");

      if (loginBtn) {
        loginBtn.disabled = false;
        loginBtn.textContent = "Login";
      }

      return;
    }

    const userData = userSnapshot.data();

    if (userData.role === "admin") {
      showLoginMessage("Welcome Admin", "success");
      navigate("admin");
    } else {
      showLoginMessage(`Welcome ${userData.name}`, "success");
      navigate("shop");
    }

  } catch (error) {
    console.error("Login error:", error);

    if (loginBtn) {
      loginBtn.disabled = false;
      loginBtn.textContent = "Login";
    }

    switch (error.code) {
      case "auth/user-not-found":
        showLoginMessage("No account found with this email.");
        break;
      case "auth/wrong-password":
      case "auth/invalid-credential":
        showLoginMessage("Invalid email or password.");
        break;
      case "auth/network-request-failed":
        showLoginMessage("Network error. Try again.");
        break;
      default:
        showLoginMessage(error.message);
    }
  }
};

/* =========================================================
   FORGOT PASSWORD
========================================================= */
window.forgotPassword = async function () {
  const email = document.getElementById("login-email")?.value.trim();

  if (!email) {
    showLoginMessage("Please enter your email first.");
    return;
  }

  try {
    await sendPasswordResetEmail(auth, email);

    showLoginMessage(
      "Password reset link sent. Please check your email.",
      "success"
    );

  } catch (error) {
    console.error("Password reset error:", error);

    switch (error.code) {
      case "auth/invalid-email":
        showLoginMessage("Please enter a valid email address.");
        break;
      case "auth/user-not-found":
        showLoginMessage("No account found with this email.");
        break;
      case "auth/network-request-failed":
        showLoginMessage("Network error. Please try again.");
        break;
      default:
        showLoginMessage(error.message);
    }
  }
};

/* =========================================================
   LOGOUT USER
========================================================= */
window.logoutUser = async function () {
  try {
    await signOut(auth);

    cart = [];

    if (currentUserId) {
      localStorage.removeItem(`cart_${currentUserId}`);
    }

    currentUserId = null;
    localStorage.removeItem("cart");

    renderCart();
    updateCartUI();
    navigate("shop");

  } catch (error) {
    console.error("Logout error:", error);
  }
};
/* =========================================================
   HERO VISIBILITY
========================================================= */
function updateHeroVisibility(page) {
  const hero = document.querySelector(".hero");
  if (!hero) return;

  hero.style.display = page === "shop" ? "grid" : "none";
}

/* =========================================================
   SPA NAVIGATION
========================================================= */
window.navigate = function (page) {
  currentPage = page;
sessionStorage.setItem("currentPage", page);
  document.querySelector(".header")?.classList.remove("menu-open");
  updateHeroVisibility(page);

  if (!appContainer) {
    console.error("SPA container not found.");
    return;
  }
// Prevent logged-in customers and admins from accessing Track Order
if (
  page === "track" &&
  (document.body.classList.contains("customer-user") ||
   document.body.classList.contains("admin-user"))
) {
  page = "orders";
}
  if (page === "shop") {
    appContainer.innerHTML = shopView();
    loadProductsFromFirebase();
  }

  else if (page === "track") {
    appContainer.innerHTML = trackView();

    const input = document.getElementById("track-id");
    const result = document.getElementById("track-result");

    if (input && result) {
      input.addEventListener("input", () => {
        result.innerHTML = "";
      });
    }
  }

  else if (page === "login") {
    appContainer.innerHTML = loginView();
  }

  else if (page === "register") {
    appContainer.innerHTML = registerView();
  }

  else if (page === "admin") {
    appContainer.innerHTML = adminView();
    const savedTab = sessionStorage.getItem("adminTab") || "overview";

setTimeout(() => {

  document
    .querySelector(`.admin-tab[onclick*="${savedTab}"]`)
    ?.click();

}, 50);

      loadOrders();
      loadAdminProducts();
      initAddProductForm();
    
  }

  else if (page === "orders") {
    appContainer.innerHTML = myOrdersView();

    setTimeout(() => {
      loadMyOrders();
    }, 0);
  }

  renderBottomNav(
    document.body.classList.contains("admin-user")
      ? "admin"
      : document.body.classList.contains("customer-user")
        ? "customer"
        : "guest"
  );

  window.scrollTo({
    top: 0,
    left: 0,
    behavior: "auto"
  });
};
window.goHome = function () {
  if (document.body.classList.contains("admin-user")) {
    navigate("admin");
    return;
  }

  navigate("shop");

  setTimeout(() => {
    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }, 50);
};
/* =========================================================
   TRACK ORDER
========================================================= */
window.trackOrder = async function () {
  const input = document.getElementById("track-id");
  const resultBox = document.getElementById("track-result");

  if (!input || !resultBox) return;

  const orderId = input.value.trim();
  const phoneInput = document.getElementById("track-phone");
  const phone = phoneInput?.value.trim();

  resultBox.innerHTML = "";
  resultBox.style.display = "block";

if (!orderId || !phone) {
  resultBox.innerHTML = `
    <div class="message error">
      ❌ Please enter Order ID and phone number.
    </div>
  `;
  return;
}
  resultBox.innerHTML = `
    <div class="message info">
      Checking order...
    </div>
  `;

  try {
    const response = await fetch(`${API_BASE_URL}/track-order/${orderId}?phone=${encodeURIComponent(phone)}`
);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Order not found.");
    }

    const order = data.order;

    resultBox.innerHTML = `
      <div class="message success">
        <p><strong>Status:</strong> ${order.status || "Pending"}</p>
        <p><strong>Total:</strong> SR ${Number(order.total || 0).toFixed(2)}</p>
        <p><strong>Payment:</strong> ${order.paymentMethod || "-"}</p>
      </div>
    `;

  } catch (error) {
    console.error("Tracking error:", error);

    resultBox.innerHTML = `
      <div class="message error">
        ❌ Incorrect Order/Phone number or order does not exist.
      </div>
    `;
  }
};
/* =========================================================
   APP INIT
   Runs once when the app starts.
========================================================= */
function initApp() {
  cart = JSON.parse(localStorage.getItem("cart")) || [];

  renderCart();
  updateCartUI();

  const checkoutBtn = document.getElementById("checkout-btn");
  const clearCartBtn = document.getElementById("clear-cart-btn");
  const checkoutForm = document.getElementById("checkout-form");

  const cartIcon = document.getElementById("cart-icon");
  const closeCartBtn = document.getElementById("close-cart");
  const cartOverlay = document.getElementById("cart-overlay");

  if (checkoutBtn) {
    checkoutBtn.addEventListener("click", () => {
      if (cart.length === 0) {
        showCheckoutMessage("Your cart is empty.");
        return;
      }

      document.getElementById("delivery-payment").style.display = "flex";
    });
  }

  if (clearCartBtn) {
    clearCartBtn.addEventListener("click", clearCart);
  }

  if (checkoutForm) {
    checkoutForm.addEventListener("submit", placeOrder);
  }

  if (cartIcon) {
    cartIcon.addEventListener("click", openCart);
  }

  if (closeCartBtn) {
    closeCartBtn.addEventListener("click", closeCart);
  }

  if (cartOverlay) {
    cartOverlay.addEventListener("click", closeCart);
  }

  loadProductsFromFirebase();
}

/* =========================================================
   CART: CLEAR CART
========================================================= */
function clearCart() {
  cart = [];

  localStorage.removeItem("cart");

  if (currentUserId) {
    localStorage.removeItem(`cart_${currentUserId}`);
  }

  renderCart();
  updateCartUI();
}

/* =========================================================
   CHECKOUT: PLACE ORDER
========================================================= */
async function placeOrder(event) {
  event.preventDefault();

  if (cart.length === 0) {
    showCheckoutMessage("Your cart is empty.");
    return;
  }

  const name = document.getElementById("name")?.value.trim();
  const address = document.getElementById("address")?.value.trim();
  const city = document.getElementById("city")?.value.trim();
  const phone = document.getElementById("phone")?.value.trim();
  const deliveryMethod = document.getElementById("delivery-method")?.value;
  const paymentMethod = document.getElementById("payment-method")?.value;
  

  showCheckoutMessage("");

  if (name.length < 3) {
    showCheckoutMessage("Name must be at least 3 characters.");
    return;
  }

  if (address.length < 10) {
    showCheckoutMessage("Please enter a complete address.");
    return;
  }

  if (city.length < 2) {
    showCheckoutMessage("Please enter a valid city.");
    return;
  }

  const phoneRegex = /^05\d{8}$/;

  if (!phoneRegex.test(phone)) {
    showCheckoutMessage("Enter a valid Saudi mobile number.");
    return;
  }

  try {
    const user = auth.currentUser;
    const idToken = user ? await user.getIdToken() : null;

    showCheckoutMessage("Processing your order...", "success");

    const response = await fetch(`${API_BASE_URL}/place-order`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {})
      },
      body: JSON.stringify({
        customerName: name,
        address,
        city,
        phone,
        deliveryMethod,
        paymentMethod,
        items: cart.map((item) => ({
          productId: item.id,
          quantity: item.quantity
        }))
      })
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Failed to place order.");
    }

    showCheckoutMessage("");
    showOrderSuccessModal(result, paymentMethod);

    clearCart();

    const checkoutForm = document.getElementById("checkout-form");
    const deliveryBox = document.getElementById("delivery-payment");

    if (checkoutForm) checkoutForm.reset();
    if (deliveryBox) deliveryBox.style.display = "none";

  } catch (error) {
    console.error("Order error:", error);
    showCheckoutMessage(error.message || "Failed to save order.");
  }
}

/* =========================================================
   CHECKOUT: ORDER SUCCESS MODAL
========================================================= */
function showOrderSuccessModal(result, paymentMethod) {
  const modal = document.getElementById("order-modal");
  const orderText = document.getElementById("order-id-text");

  if (!modal || !orderText) return;

  if (paymentMethod === "card") {
    orderText.innerHTML = `
      Your Order ID:<br>
      <strong>${result.orderId}</strong><br><br>
      Total: <strong>SR ${Number(result.total || 0).toFixed(2)}</strong><br><br>

      <button
        id="pay-btn"
        class="primary-btn"
        onclick="mockCardPayment('${result.orderId}')"
      >
        Pay Now
      </button>
    `;
  } else {
    orderText.innerHTML = `
      Your Order ID:<br>
      <strong>${result.orderId}</strong>
    `;
  }

  modal.style.display = "flex";
}
/* =========================================================
   SPA VIEW: ADMIN DASHBOARD
========================================================= */
function adminView() {
  return `
    <section class="admin-header">
      <div>
        <h2>📊 Admin Dashboard</h2>
        <p>Manage products, orders, inventory and revenue.</p>
      </div>
    </section>

    <div class="admin-tabs">
      <button class="admin-tab active" onclick="showAdminTab(event, 'overview')">📈 Overview</button>
      <button class="admin-tab" onclick="showAdminTab(event, 'products')">📦 Products</button>
      <button class="admin-tab" onclick="showAdminTab(event, 'orders')">🛒 Orders</button>
    </div>

    <section id="admin-overview-tab" class="admin-tab-content active">
      <div class="dashboard-cards">
        <div class="dashboard-card card-orders"><div class="card-icon">📦</div><div><h3>Total Orders</h3><p id="total-orders">0</p></div></div>
        <div class="dashboard-card card-pending"><div class="card-icon">⏳</div><div><h3>Pending</h3><p id="pending-orders">0</p></div></div>
        <div class="dashboard-card card-delivered"><div class="card-icon">✅</div><div><h3>Delivered</h3><p id="delivered-orders">0</p></div></div>
        <div class="dashboard-card card-preparing"><div class="card-icon">👨‍🍳</div><div><h3>Preparing</h3><p id="preparing-orders">0</p></div></div>
        <div class="dashboard-card card-out"><div class="card-icon">🚚</div><div><h3>Out for Delivery</h3><p id="out-orders">0</p></div></div>
        <div class="dashboard-card card-revenue"><div class="card-icon">💰</div><div><h3>Revenue</h3><p id="total-revenue">SR 0</p></div></div>
      </div>
    </section>

    <section id="admin-products-tab" class="admin-tab-content">
      <section class="admin-section">
        <h2>📦 Manage Products</h2>

        <div class="admin-product-tools">
          <input
            type="text"
            id="admin-product-search"
            class="admin-product-search"
            placeholder="Search by product name, category, or product ID"
            oninput="renderAdminProducts()"
          />

          <select id="admin-product-filter" onchange="renderAdminProducts()">
            <option value="all">All Products</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
            <option value="low-stock">Low Stock</option>
            <option value="out-of-stock">Out of Stock</option>
            <option value="name-az">Name A-Z</option>
            <option value="price-low">Price Low to High</option>
            <option value="price-high">Price High to Low</option>
            <option value="stock-low">Stock Low to High</option>
          </select>
        </div>

        <p id="admin-product-count" class="admin-product-count"></p>
        <div id="admin-products-container"></div>
      </section>

      <section class="admin-section">
        <h2>➕ Add New Product</h2>

        <form id="add-product-form" class="admin-form">
          <input type="text" id="product-name" placeholder="Product Name" required />
          <input type="text" id="product-description" placeholder="Description" />
          <input type="text" id="product-category" placeholder="Category" required />
          <input type="number" id="product-price" placeholder="Price" required />
          <input type="text" id="product-image" placeholder="Image URL or file name" />
          <input type="number" id="product-stock" placeholder="Stock" required />

          <select id="product-active">
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>

          <button type="submit">Add Product</button>
        </form>
      </section>
    </section>

    <section id="admin-orders-tab" class="admin-tab-content">
      <section class="admin-section">
        <h2>Manage Orders</h2>

        <div class="order-tools">
          <input
            type="text"
            id="order-search"
            placeholder="Search by order ID, name, or phone"
            oninput="renderFilteredOrders()"
          />

          <select id="order-status-filter" onchange="renderFilteredOrders()">
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Preparing">Preparing</option>
            <option value="Out for Delivery">Out for Delivery</option>
            <option value="Delivered">Delivered</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        </div>

        <div id="orders-container"></div>
      </section>
    </section>
  `;
}

/* =========================================================
   ADMIN TAB SWITCHING
========================================================= */
window.showAdminTab = function (event, tabName) {

  sessionStorage.setItem("adminTab", tabName);

  document.querySelectorAll(".admin-tab").forEach(tab =>
    tab.classList.remove("active")
  );

  document.querySelectorAll(".admin-tab-content").forEach(tab =>
    tab.classList.remove("active")
  );

  event.currentTarget.classList.add("active");

  document
    .getElementById(`admin-${tabName}-tab`)
    ?.classList.add("active");
};
/* =========================================================
   ADMIN: LOAD PRODUCTS
========================================================= */
async function loadAdminProducts() {
  const container = document.getElementById("admin-products-container");
  if (!container) return;

  try {
    const snapshot = await getDocs(collection(db, "products"));

    adminProducts = snapshot.docs.map((productDoc) => ({
      id: productDoc.id,
      ...productDoc.data()
    }));

    renderAdminProducts();

  } catch (error) {
    console.error("Error loading admin products:", error);
    container.innerHTML = "<p>Failed to load products.</p>";
  }
}

/* =========================================================
   ADMIN: RENDER PRODUCTS
========================================================= */
window.renderAdminProducts = function () {
  const container = document.getElementById("admin-products-container");
  if (!container) return;

  const searchValue =
    document.getElementById("admin-product-search")?.value.toLowerCase().trim() || "";

  const filterValue =
    document.getElementById("admin-product-filter")?.value || "all";

  let filteredProducts = adminProducts.filter((product) => {
    const id = product.id?.toLowerCase() || "";
    const name = product.name?.toLowerCase() || "";
    const category = product.category?.toLowerCase() || "";

    return (
      id.includes(searchValue) ||
      name.includes(searchValue) ||
      category.includes(searchValue)
    );
  });

  filteredProducts = applyAdminProductFilter(filteredProducts, filterValue);

  const countEl = document.getElementById("admin-product-count");
  if (countEl) {
    countEl.textContent = `Showing ${filteredProducts.length} product(s)`;
  }

  if (filteredProducts.length === 0) {
    container.innerHTML = `<p>No matching products found.</p>`;
    return;
  }

  container.innerHTML = "";

  filteredProducts.forEach((product) => {
    container.appendChild(createAdminProductCard(product));
  });
};

/* =========================================================
   ADMIN: PRODUCT FILTERS
========================================================= */
function applyAdminProductFilter(productList, filterValue) {
  let list = [...productList];

  if (filterValue === "active") {
    list = list.filter((product) => product.isActive !== false);
  }

  if (filterValue === "inactive") {
    list = list.filter((product) => product.isActive === false);
  }

  if (filterValue === "low-stock") {
    list = list.filter((product) => {
      const stock = Number(product.stock ?? 0);
      return stock > 0 && stock <= 5;
    });
  }

  if (filterValue === "out-of-stock") {
    list = list.filter((product) => Number(product.stock ?? 0) <= 0);
  }

  if (filterValue === "name-az") {
    list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }

  if (filterValue === "price-low") {
    list.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
  }

  if (filterValue === "price-high") {
    list.sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
  }

  if (filterValue === "stock-low") {
    list.sort((a, b) => Number(a.stock || 0) - Number(b.stock || 0));
  }

  return list;
}

/* =========================================================
   ADMIN: CREATE PRODUCT CARD
========================================================= */
function createAdminProductCard(product) {
  const card = document.createElement("div");
  card.className = "admin-product-card admin-product-modern";

  const id = product.id;
  const stock = Number(product.stock ?? 0);
  const price = Number(product.price || 0);
  const isActive = product.isActive !== false;

  let stockClass = "stock-good";
  let stockText = "In Stock";

  if (stock <= 0) {
    stockClass = "stock-out";
    stockText = "Out of Stock";
  } else if (stock <= 5) {
    stockClass = "stock-low";
    stockText = "Low Stock";
  }

  card.innerHTML = `
    <div class="admin-product-img-box">
      <img
        src="${product.image || "images/placeholder-product.jpg"}"
        alt="${product.name || "Product"}"
        class="admin-product-img"
      />
    </div>

    <div class="admin-product-info">
      <div class="admin-product-top">
        <div>
          <h3>${product.name || "Unnamed Product"}</h3>
          <p class="admin-product-category">${product.category || "-"}</p>
          <p class="admin-product-id">ID: ${id}</p>
        </div>

        <span class="product-status ${isActive ? "status-active" : "status-inactive"}">
          ${isActive ? "Active" : "Inactive"}
        </span>
      </div>

      <p class="admin-product-description">
        ${product.description || "No description added."}
      </p>

      <div class="admin-product-meta">
        <span><strong>Price:</strong> SR ${price.toFixed(2)}</span>
        <span><strong>Stock:</strong> ${stock}</span>
        <span class="stock-badge ${stockClass}">${stockText}</span>
      </div>

      <div class="admin-product-actions">
        <button class="edit-product-btn" onclick="editProductPrompt('${id}')">
          ✏️ Edit
        </button>

        <button
          class="${isActive ? "deactivate-product-btn" : "activate-product-btn"}"
          onclick="toggleProductStatus('${id}', ${isActive})"
        >
          ${isActive ? "Deactivate" : "Activate"}
        </button>
      </div>
    </div>
  `;

  return card;
}

/* =========================================================
   ADMIN: INIT ADD PRODUCT FORM
========================================================= */
function initAddProductForm() {
  const form = document.getElementById("add-product-form");
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = document.getElementById("product-name")?.value.trim();
    const description = document.getElementById("product-description")?.value.trim();
    const category = document.getElementById("product-category")?.value.trim();
    const price = Number(document.getElementById("product-price")?.value);
    const image = document.getElementById("product-image")?.value.trim();
    const stock = Number(document.getElementById("product-stock")?.value);
    const isActive = document.getElementById("product-active")?.value === "true";

    if (!name || !category || Number.isNaN(price) || Number.isNaN(stock)) {
      alert("Please fill all required product fields correctly.");
      return;
    }

    try {
      await addDoc(collection(db, "products"), {
        name,
        description,
        category,
        price,
        image,
        stock,
        isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      form.reset();
      alert("Product added successfully.");

      loadAdminProducts();
      loadProductsFromFirebase();

    } catch (error) {
      console.error("Error adding product:", error);
      alert("Failed to add product: " + error.message);
    }
  });
}

/* =========================================================
   ADMIN: TOGGLE PRODUCT STATUS
========================================================= */
async function toggleProductStatus(productId, currentStatus) {
  try {
    await updateDoc(doc(db, "products", productId), {
      isActive: !currentStatus,
      updatedAt: serverTimestamp()
    });

    loadAdminProducts();
    loadProductsFromFirebase();

  } catch (error) {
    console.error("Error updating product status:", error);
    alert("Failed to update product status.");
  }
}

window.toggleProductStatus = toggleProductStatus;

/* =========================================================
   ADMIN: EDIT PRODUCT
========================================================= */
window.editProductPrompt = async function (productId) {
  const product = adminProducts.find((item) => item.id === productId);
  if (!product) return;

  const newName = prompt("Product Name:", product.name || "");
  if (newName === null) return;

  const newDescription = prompt("Description:", product.description || "");
  if (newDescription === null) return;

  const newCategory = prompt("Category:", product.category || "");
  if (newCategory === null) return;

  const newPrice = prompt("Price:", product.price || 0);
  if (newPrice === null) return;

  const newImage = prompt("Image:", product.image || "");
  if (newImage === null) return;

  const newStock = prompt("Stock:", product.stock ?? 0);
  if (newStock === null) return;

  const activeAnswer = prompt(
    "Active? yes/no",
    product.isActive !== false ? "yes" : "no"
  );

  if (activeAnswer === null) return;

  try {
    await updateDoc(doc(db, "products", productId), {
      name: newName.trim(),
      description: newDescription.trim(),
      category: newCategory.trim(),
      price: Number(newPrice),
      image: newImage.trim(),
      stock: Number(newStock),
      isActive: activeAnswer.toLowerCase() === "yes",
      updatedAt: serverTimestamp()
    });

    alert("Product updated successfully.");

    loadAdminProducts();
    loadProductsFromFirebase();

  } catch (error) {
    console.error("Error updating product:", error);
    alert("Failed to update product.");
  }
};/* =========================================================
   ADMIN: LOAD ALL ORDERS
========================================================= */
async function loadOrders() {
  const container = document.getElementById("orders-container");
  if (!container) return;

  try {
    const ordersQuery = query(
      collection(db, "orders"),
      orderBy("createdAt", "desc")
    );

    const snapshot = await getDocs(ordersQuery);

    adminOrders = snapshot.docs.map((orderDoc) => ({
      id: orderDoc.id,
      ...orderDoc.data()
    }));

    renderFilteredOrders();

  } catch (error) {
    console.error("Error loading orders:", error);
    container.innerHTML = "<p>Failed to load orders.</p>";
  }
}

/* =========================================================
   ADMIN: FILTER AND RENDER ORDERS
========================================================= */
window.renderFilteredOrders = function () {
  const container = document.getElementById("orders-container");
  if (!container) return;

  const searchValue =
    document.getElementById("order-search")?.value.toLowerCase().trim() || "";

  const statusFilter =
    document.getElementById("order-status-filter")?.value || "All";

  const filteredOrders = adminOrders.filter((order) => {
    const status = order.status || "Pending";

    const matchesStatus =
      statusFilter === "All" || status === statusFilter;

    const matchesSearch =
      order.id.toLowerCase().includes(searchValue) ||
      (order.customerName || "").toLowerCase().includes(searchValue) ||
      (order.phone || "").toLowerCase().includes(searchValue);

    return matchesStatus && matchesSearch;
  });

  updateDashboardStats(filteredOrders);

  if (filteredOrders.length === 0) {
    container.innerHTML = "<p>No matching orders found.</p>";
    return;
  }

  container.innerHTML = "";

  filteredOrders.forEach((order) => {
    container.appendChild(createAdminOrderCard(order));
  });
};

/* =========================================================
   ADMIN: CREATE ORDER CARD
========================================================= */
function createAdminOrderCard(order) {
  const card = document.createElement("div");
  card.className = "order-card";

  const status = order.status || "Pending";

  const itemsHtml = (order.items || [])
    .map((item) => `<li>${item.name} × ${item.quantity}</li>`)
    .join("");

  card.innerHTML = `
    <h3>Order #${order.id}</h3>

    <p><b>Name:</b> ${order.customerName || "-"}</p>
    <p><b>Phone:</b> ${order.phone || "-"}</p>
    <p><b>City:</b> ${order.city || "-"}</p>
    <p><b>Status:</b> ${status}</p>

    <select
      data-old-status="${status}"
      onchange="confirmStatusChange(this, '${order.id}')"
    >
      <option value="Pending" ${status === "Pending" ? "selected" : ""}>Pending</option>
      <option value="Preparing" ${status === "Preparing" ? "selected" : ""}>Preparing</option>
      <option value="Out for Delivery" ${status === "Out for Delivery" ? "selected" : ""}>Out for Delivery</option>
      <option value="Delivered" ${status === "Delivered" ? "selected" : ""}>Delivered</option>
      <option value="Cancelled" ${status === "Cancelled" ? "selected" : ""}>Cancelled</option>
    </select>

    <h4>Items Ordered</h4>
    <ul>${itemsHtml}</ul>

    <p><b>Total:</b> SR ${Number(order.total || 0).toFixed(2)}</p>
    <hr>
  `;

  return card;
}

/* =========================================================
   ADMIN: DASHBOARD STATS
========================================================= */
function updateDashboardStats(orders) {
  const stats = {
    total: orders.length,
    pending: 0,
    delivered: 0,
    preparing: 0,
    outForDelivery: 0,
    revenue: 0
  };

  orders.forEach((order) => {
    const status = order.status || "Pending";

    if (status === "Pending") stats.pending++;
    if (status === "Delivered") stats.delivered++;
    if (status === "Preparing") stats.preparing++;
    if (status === "Out for Delivery") stats.outForDelivery++;

    stats.revenue += Number(order.total || 0);
  });

  const totalOrdersEl = document.getElementById("total-orders");
  const pendingOrdersEl = document.getElementById("pending-orders");
  const deliveredOrdersEl = document.getElementById("delivered-orders");
  const preparingOrdersEl = document.getElementById("preparing-orders");
  const outOrdersEl = document.getElementById("out-orders");
  const revenueEl = document.getElementById("total-revenue");

  if (totalOrdersEl) totalOrdersEl.textContent = stats.total;
  if (pendingOrdersEl) pendingOrdersEl.textContent = stats.pending;
  if (deliveredOrdersEl) deliveredOrdersEl.textContent = stats.delivered;
  if (preparingOrdersEl) preparingOrdersEl.textContent = stats.preparing;
  if (outOrdersEl) outOrdersEl.textContent = stats.outForDelivery;
  if (revenueEl) revenueEl.textContent = `SR ${stats.revenue.toFixed(2)}`;
}

/* =========================================================
   ADMIN: UPDATE ORDER STATUS
========================================================= */
async function updateStatus(orderId, newStatus) {
  try {
    const user = auth.currentUser;

    if (!user) {
      alert("Please login first.");
      return;
    }

    const idToken = await user.getIdToken();

    const response = await fetch(`${API_BASE_URL}/admin/update-order-status`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`
      },
      body: JSON.stringify({
        orderId,
        status: newStatus
      })
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Failed to update order status.");
    }

    loadOrders();

  } catch (error) {
    console.error("Update status error:", error);
    alert("Failed to update order status: " + error.message);
  }
}

window.updateStatus = updateStatus;

/* =========================================================
   ADMIN: CONFIRM STATUS CHANGE
========================================================= */
window.confirmStatusChange = async function (select, orderId) {
  const oldStatus = select.dataset.oldStatus;
  const newStatus = select.value;

  if (oldStatus === newStatus) return;

  const confirmChange = confirm(
    `Change order status from "${oldStatus}" to "${newStatus}"?`
  );

  if (!confirmChange) {
    select.value = oldStatus;
    return;
  }

  await updateStatus(orderId, newStatus);
};
/* =========================================================
   CUSTOMER: LOAD MY ORDERS
========================================================= */
async function loadMyOrders() {
  const container = document.getElementById("my-orders-container");
  if (!container) return;

  const user = auth.currentUser;

  if (!user) {
    container.innerHTML = "<p>Please login to view your orders.</p>";
    return;
  }

  try {
    const ordersQuery = query(
      collection(db, "orders"),
      where("userId", "==", user.uid),
      orderBy("createdAt", "desc")
    );

    const snapshot = await getDocs(ordersQuery);

    if (snapshot.empty) {
      container.innerHTML = `<p class="empty-orders">You have no orders yet.</p>`;
      return;
    }

    container.innerHTML = "";

    snapshot.forEach((orderDoc) => {
      container.appendChild(createMyOrderCard(orderDoc.id, orderDoc.data()));
    });

  } catch (error) {
    console.error("Failed to load my orders:", error);
    container.innerHTML = `<p>Failed to load your orders: ${error.message}</p>`;
  }
}

/* =========================================================
   CUSTOMER: CREATE ORDER CARD
========================================================= */
function createMyOrderCard(orderId, order) {
  const card = document.createElement("div");
  card.className = "my-order-card";

  const status = order.status || "Pending";
  const paymentStatus = order.paymentStatus || "pending";

  const createdAt = order.createdAt?.toDate
    ? order.createdAt.toDate().toLocaleString()
    : "N/A";

  const itemsHtml = (order.items || [])
    .map((item) => `
      <div class="order-item-row">
        <div class="order-item-left">
          ${
            item.image
              ? `<img src="${item.image}" alt="${item.name}" class="order-item-img">`
              : ""
          }

          <div>
            <p class="order-item-name">${item.name || "Product"}</p>
            <p class="order-item-meta">Qty: ${item.quantity || 0}</p>
          </div>
        </div>

        <div class="order-item-price">
          SR ${Number(item.price || 0).toFixed(2)}
        </div>
        
      </div>
    `)
    .join("");

  card.innerHTML = `
    <div class="my-order-top">
      <div>
        <h3 class="order-title">Order #${orderId}</h3>
        <p class="order-date">${createdAt}</p>
      </div>

      <div class="order-badges">
        <span class="status-badge ${getStatusClass(status)}">
          ${status}
        </span>

        <span class="payment-badge ${getPaymentStatusClass(paymentStatus)}">
          ${paymentStatus}
        </span>
      </div>
    </div>

    <div class="order-summary-grid">
      <p><strong>Total:</strong> SR ${Number(order.total || 0).toFixed(2)}</p>
      <p><strong>Payment:</strong> ${order.paymentMethod || "-"}</p>
      <p><strong>Delivery:</strong> ${order.deliveryMethod || "-"}</p>
      <p><strong>City:</strong> ${order.city || "-"}</p>
    </div>

    <button class="toggle-items-btn" onclick="toggleOrderItems('${orderId}')">
      View Items
    </button>

    ${
      status === "Pending"
        ? `
          <button
            class="cancel-order-btn"
            onclick="cancelMyOrder('${orderId}')"
          >
            Cancel Order
          </button>
        `
        : ""
    }

    <div id="items-${orderId}" class="order-items-box" style="display:none;">
      ${itemsHtml}
    </div>
  `;

  return card;
}

/* =========================================================
   CUSTOMER: CANCEL MY ORDER
========================================================= */
window.cancelMyOrder = async function (orderId) {
  const confirmCancel = confirm("Are you sure you want to cancel this order?");
  if (!confirmCancel) return;

  try {
    const user = auth.currentUser;

    if (!user) {
      alert("Please login first.");
      return;
    }

    const idToken = await user.getIdToken();

    const response = await fetch(`${API_BASE_URL}/customer/cancel-order`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`
      },
      body: JSON.stringify({ orderId })
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Failed to cancel order.");
    }

    alert("Order cancelled successfully.");
    loadMyOrders();

  } catch (error) {
    console.error("Cancel order error:", error);
    alert("Failed to cancel order: " + error.message);
  }
};

/* =========================================================
   CUSTOMER: TOGGLE ORDER ITEMS
========================================================= */
window.toggleOrderItems = function (orderId) {
  const box = document.getElementById(`items-${orderId}`);
  if (!box) return;

  box.style.display = box.style.display === "none" ? "block" : "none";
};
/* =========================================================
   ORDER STATUS CLASS HELPER
========================================================= */
function getStatusClass(status) {
  const value = (status || "").toLowerCase();

  if (value === "pending") return "status-pending";
  if (value === "preparing") return "status-preparing";
  if (value === "out for delivery") return "status-out";
  if (value === "delivered") return "status-delivered";
  if (value === "cancelled") return "status-cancelled";

  return "status-default";
}

/* =========================================================
   PAYMENT STATUS CLASS HELPER
========================================================= */
function getPaymentStatusClass(status) {
  const value = (status || "").toLowerCase();

  if (value === "paid") return "payment-paid";
  if (value === "unpaid") return "payment-unpaid";
  if (value === "pending") return "payment-pending";
  if (value === "failed") return "payment-failed";

  return "payment-default";
}

/* =========================================================
   MOCK CARD PAYMENT
========================================================= */
window.mockCardPayment = async function (orderId) {
  const orderText = document.getElementById("order-id-text");
  const payBtn = document.getElementById("pay-btn");

  if (!orderText) return;

  try {
    if (payBtn) {
      payBtn.disabled = true;
      payBtn.textContent = "Processing...";
    }

    orderText.innerHTML = `
      ⏳ Processing Payment...<br><br>
      Please wait.
    `;

    const user = auth.currentUser;
    const idToken = user ? await user.getIdToken() : null;

    const response = await fetch(`${API_BASE_URL}/mock-payment-success`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {})
      },
      body: JSON.stringify({ orderId })
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Payment failed.");
    }

    orderText.innerHTML = `
      Payment Successful ✅<br><br>
      Your Order ID:<br>
      <strong>${orderId}</strong>
    `;

  } catch (error) {
    console.error("Payment error:", error);

    orderText.innerHTML = `
      Payment Failed ❌<br><br>
      ${error.message}
    `;
  }
};

/* =========================================================
   WINDOW LOAD
========================================================= */
window.onload = function () {
  setTimeout(() => {
    const splash = document.getElementById("splash-screen");

    if (splash) {
      splash.classList.add("hide");
    }
  }, 1200);

  try {
    const savedPage = sessionStorage.getItem("currentPage") || "shop";

    navigate(savedPage);
    initApp();

  } catch (error) {
    console.error("App startup error:", error);

    const splash = document.getElementById("splash-screen");

    if (splash) {
      splash.classList.add("hide");
    }
  }
};
