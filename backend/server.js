const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { db, auth } = require("./firebaseAdmin");
const { FieldValue } = require("firebase-admin/firestore");

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

/* =========================================================
   HEALTH CHECK
========================================================= */
app.get("/", (req, res) => {
  res.json({ message: "Farmse backend is running" });
});

/* =========================================================
   AUTH MIDDLEWARE
   Verifies Firebase ID token from Authorization header
========================================================= */
async function verifyFirebaseToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        error: "Missing or invalid Authorization header"
      });
    }

    const idToken = authHeader.split("Bearer ")[1];
    const decodedToken = await auth.verifyIdToken(idToken);

    req.user = decodedToken;
    next();
  } catch (error) {
    console.error("Token verification failed:", error);
    return res.status(401).json({
      success: false,
      error: "Unauthorized"
    });
  }
}

/* =========================================================
   ADMIN MIDDLEWARE
   Allows only users with Firestore role = "admin"
========================================================= */
async function requireAdmin(req, res, next) {
  try {
    const uid = req.user.uid;

    const userRef = db.collection("users").doc(uid);
    const userSnap = await userRef.get();

    if (!userSnap.exists) {
      return res.status(403).json({
        success: false,
        error: "User profile not found"
      });
    }

    const userData = userSnap.data();

    if (userData.role !== "admin") {
      return res.status(403).json({
        success: false,
        error: "Admin access required"
      });
    }

    next();
  } catch (error) {
    console.error("Admin check failed:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to verify admin access"
    });
  }
}

/* =========================================================
   PLACE ORDER
   - verifies customer
   - checks stock
   - reduces stock
   - creates order
   - all inside a Firestore transaction
========================================================= */

async function optionalFirebaseToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";

    if (!authHeader.startsWith("Bearer ")) {
      req.user = null;
      return next();
    }

    const idToken = authHeader.split("Bearer ")[1];
    const decodedToken = await auth.verifyIdToken(idToken);

    req.user = decodedToken;
    next();

  } catch (error) {
    req.user = null;
    next();
  }
}


app.post("/place-order", optionalFirebaseToken, async (req, res) => {
  try {
   const uid = req.user ? req.user.uid : null;
    const {
      customerName,
      address,
      city,
      phone,
      deliveryMethod,
      paymentMethod,
      items
    } = req.body;

    if (
      !customerName ||
      !address ||
      !city ||
      !phone ||
      !deliveryMethod ||
      !paymentMethod
    ) {
      return res.status(400).json({
        success: false,
        error: "Missing required customer fields"
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        error: "Order items are required"
      });
    }

    const orderRef = db.collection("orders").doc();

    const result = await db.runTransaction(async (transaction) => {
      let total = 0;
      const finalItems = [];
      const productRecords = [];

      // Read all products first
      for (const item of items) {
        const productId = item.productId;
        const quantity = Number(item.quantity || 0);

        if (!productId || quantity <= 0) {
          throw new Error("Invalid product item in order");
        }

        const productRef = db.collection("products").doc(productId);
        const productSnap = await transaction.get(productRef);

        if (!productSnap.exists) {
          throw new Error(`Product not found: ${productId}`);
        }

        const productData = productSnap.data();
        const currentStock = Number(productData.stock || 0);
        const price = Number(productData.price || 0);
        const isActive = productData.isActive !== false;

        if (!isActive) {
          throw new Error(`${productData.name || "Product"} is inactive`);
        }

        if (currentStock < quantity) {
          throw new Error(
            `Not enough stock for ${productData.name || "product"}`
          );
        }

        productRecords.push({
          productRef,
          productData,
          quantity
        });

        total += price * quantity;

        finalItems.push({
          productId,
          name: productData.name || item.name || "",
          price,
          quantity,
          image: productData.image || item.image || ""
        });
      }

      // For COD, reduce stock immediately.
// For card, stock will be reduced only after mock payment success.
if (paymentMethod === "cod") {
  for (const record of productRecords) {
    const currentStock = Number(record.productData.stock || 0);

    transaction.update(record.productRef, {
      stock: currentStock - record.quantity,
      updatedAt: FieldValue.serverTimestamp()
    });
  }
}

      transaction.set(orderRef, {
        userId: uid,
        customerName,
        address,
        city,
        phone,
        deliveryMethod,
        paymentMethod,
        paymentStatus: paymentMethod === "cod" ? "unpaid" : "pending",
        stockDeducted: paymentMethod === "cod",
        status: "Pending",
        items: finalItems,
        total,
        createdAt: FieldValue.serverTimestamp()
      });

      return {
        orderId: orderRef.id,
        total
      };
    });

    return res.status(201).json({
      success: true,
      message: "Order placed successfully",
      orderId: result.orderId,
      total: result.total
    });

  } catch (error) {
    console.error("Place order failed:", error);

    return res.status(400).json({
      success: false,
      error: error.message || "Failed to place order"
    });
  }
});


/* =========================================================
   MOCK CARD PAYMENT SUCCESS
   - simulates successful card payment
   - updates paymentStatus to paid
========================================================= */
app.post("/mock-payment-success", optionalFirebaseToken, async (req, res) => {
    try {
    const uid = req.user ? req.user.uid : null;
    const { orderId } = req.body;

    if (!orderId) {
      return res.status(400).json({
        success: false,
        error: "orderId is required"
      });
    }

    const orderRef = db.collection("orders").doc(orderId);

    await db.runTransaction(async (transaction) => {
      const orderSnap = await transaction.get(orderRef);

      if (!orderSnap.exists) {
        throw new Error("Order not found");
      }

      const order = orderSnap.data();

     if (order.userId && order.userId !== uid) {
  throw new Error("You can only pay for your own order");
    }

      if (order.paymentMethod !== "card") {
        throw new Error("This order is not a card payment order");
      }

      if (order.paymentStatus === "paid") {
        throw new Error("Order is already paid");
      }

      if (order.stockDeducted === true) {
        throw new Error("Stock was already deducted for this order");
      }

      const items = order.items || [];
      const productDocs = [];

      // Read all products first
      for (const item of items) {
        const productId = item.productId || item.id;
        const qty = Number(item.quantity || 0);

        if (!productId || qty <= 0) {
          throw new Error("Invalid order item");
        }

        const productRef = db.collection("products").doc(productId);
        const productSnap = await transaction.get(productRef);

        if (!productSnap.exists) {
          throw new Error(`Product not found: ${productId}`);
        }

        const productData = productSnap.data();
        const currentStock = Number(productData.stock || 0);

        if (currentStock < qty) {
          throw new Error(
            `Not enough stock for ${productData.name || productId}`
          );
        }

        productDocs.push({
          ref: productRef,
          snap: productSnap,
          qty
        });
      }

      // Then write updates
      for (const product of productDocs) {
        const currentStock = Number(product.snap.data().stock || 0);

        transaction.update(product.ref, {
          stock: currentStock - product.qty,
          updatedAt: FieldValue.serverTimestamp()
        });
      }

      transaction.update(orderRef, {
        paymentStatus: "paid",
        stockDeducted: true,
        paidAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
    });

    return res.status(200).json({
      success: true,
      message: "Mock payment successful"
    });

  } catch (error) {
    console.error("Mock payment failed:", error);

    return res.status(500).json({
      success: false,
      error: error.message || "Mock payment failed"
    });
  }
});
/* =========================================================
   ADMIN: UPDATE ORDER STATUS
   Only admin can update order status
========================================================= */
app.post("/admin/update-order-status", verifyFirebaseToken, requireAdmin, async (req, res) => {
  try {
    const { orderId, status } = req.body;

    const allowedStatuses = [
      "Pending",
      "Preparing",
      "Out for Delivery",
      "Delivered",
      "Cancelled"
    ];

    if (!orderId || !status) {
      return res.status(400).json({
        success: false,
        error: "orderId and status are required"
      });
    }

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        error: "Invalid order status"
      });
    }

    const orderRef = db.collection("orders").doc(orderId);

   await db.runTransaction(async (transaction) => {
  const orderSnap = await transaction.get(orderRef);

  if (!orderSnap.exists) {
    throw new Error("Order not found");
  }

  const orderData = orderSnap.data();
  const oldStatus = orderData.status || "Pending";
  const items = orderData.items || [];

  const wasCancelled = oldStatus === "Cancelled";
  const isNowCancelled = status === "Cancelled";

  const productDocs = [];

  // STEP 1: READ all products first
  if (oldStatus !== status) {
    for (const item of items) {
      const productId = item.productId || item.id;
      const qty = Number(item.quantity || 0);

      if (!productId || qty <= 0) continue;

      const productRef = db.collection("products").doc(productId);
      const productSnap = await transaction.get(productRef);

      if (!productSnap.exists) {
        throw new Error(`Product not found: ${productId}`);
      }

      productDocs.push({
        ref: productRef,
        snap: productSnap,
        qty
      });
    }
  }

  // STEP 2: WRITE only after all reads are finished
  for (const product of productDocs) {
    const productData = product.snap.data();
    const currentStock = Number(productData.stock || 0);

    if (!wasCancelled && isNowCancelled && orderData.stockDeducted === true) {
      transaction.update(product.ref, {
        stock: currentStock + product.qty,
        updatedAt: FieldValue.serverTimestamp()
      });
    }

    if (wasCancelled && !isNowCancelled) {
      if (currentStock < product.qty) {
        throw new Error(
          `Not enough stock for ${productData.name || product.ref.id}. Available: ${currentStock}, needed: ${product.qty}`
        );
      }

      transaction.update(product.ref, {
        stock: currentStock - product.qty,
        updatedAt: FieldValue.serverTimestamp()
      });
    }
  }

  transaction.update(orderRef, {
  status,
  stockDeducted: isNowCancelled ? false : true,
  updatedAt: FieldValue.serverTimestamp()
});
});

    return res.status(200).json({
      success: true,
      message: "Order status updated successfully"
    });

  } catch (error) {
    console.error("Update order status failed:", error);

    return res.status(500).json({
      success: false,
      error: error.message || "Failed to update order status"
    });
  }
});
app.post("/customer/cancel-order", verifyFirebaseToken, async (req, res) => {
  try {
    const { orderId } = req.body;
    const userId = req.user.uid;

    if (!orderId) {
      return res.status(400).json({
        success: false,
        error: "orderId is required"
      });
    }

    const orderRef = db.collection("orders").doc(orderId);

    await db.runTransaction(async (transaction) => {
      const orderSnap = await transaction.get(orderRef);

      if (!orderSnap.exists) {
        throw new Error("Order not found");
      }

      const orderData = orderSnap.data();

      if (orderData.userId !== userId) {
        throw new Error("You can only cancel your own order");
      }

      if ((orderData.status || "Pending") !== "Pending") {
        throw new Error("Only pending orders can be cancelled");
      }

      const items = orderData.items || [];
      const productDocs = [];

      // Read all products first
     if (orderData.stockDeducted === true) {
  const items = orderData.items || [];
  const productDocs = [];

  // Read all products first
  for (const item of items) {
    const productId = item.productId || item.id;
    const qty = Number(item.quantity || 0);

    if (!productId || qty <= 0) continue;

    const productRef = db.collection("products").doc(productId);
    const productSnap = await transaction.get(productRef);

    if (!productSnap.exists) {
      throw new Error(`Product not found: ${productId}`);
    }

    productDocs.push({ ref: productRef, snap: productSnap, qty });
  }

  // Then restore stock
  for (const product of productDocs) {
    const currentStock = Number(product.snap.data().stock || 0);

    transaction.update(product.ref, {
      stock: currentStock + product.qty,
      updatedAt: FieldValue.serverTimestamp()
    });
  }
}

     transaction.update(orderRef, {
  status: "Cancelled",
  stockDeducted: false,
  cancelledBy: "customer",
  cancelledAt: FieldValue.serverTimestamp(),
  updatedAt: FieldValue.serverTimestamp()
});
    });

    return res.status(200).json({
      success: true,
      message: "Order cancelled successfully"
    });

  } catch (error) {
    console.error("Customer cancel failed:", error);

    return res.status(500).json({
      success: false,
      error: error.message || "Failed to cancel order"
    });
  }
});

/* =========================================================
   TRACK ORDER
========================================================= */
app.get("/track-order/:orderId", async (req, res) => {
  try {
    const { orderId } = req.params;
    const { phone } = req.query;

    if (!orderId || !phone) {
      return res.status(400).json({
        success: false,
        error: "Order ID and phone number are required"
      });
    }

    const orderRef = db.collection("orders").doc(orderId);
    const orderSnap = await orderRef.get();

    if (!orderSnap.exists) {
      return res.status(404).json({
        success: false,
        error: "Order not found"
      });
    }

    const order = orderSnap.data();

    if (order.phone !== phone) {
      return res.status(403).json({
        success: false,
        error: "Order ID and phone number do not match"
      });
    }

    return res.status(200).json({
      success: true,
      order: {
        status: order.status || "Pending",
        total: order.total || 0,
        paymentMethod: order.paymentMethod || "-",
        paymentStatus: order.paymentStatus || "-",
        city: order.city || "-",
        items: order.items || []
      }
    });

  } catch (error) {
    console.error("Track order failed:", error);

    return res.status(500).json({
      success: false,
      error: "Failed to track order"
    });
  }
});

/* =========================================================
   START SERVER
========================================================= */
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

