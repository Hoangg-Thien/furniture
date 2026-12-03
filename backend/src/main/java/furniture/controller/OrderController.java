package furniture.controller;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.server.ResponseStatusException;
import furniture.model.admin.AdminIdentity;
import org.springframework.web.bind.annotation.RestController;

import furniture.model.CreateOrderRequest;
import furniture.model.OrderResponse;
import furniture.service.OrderService;

// API báo giá, đặt hàng, xem và hủy đơn phía khách.
@RestController
@RequestMapping("/api/orders")
@CrossOrigin(origins = "*")
public class OrderController {

    private final OrderService orderService;

    public OrderController(OrderService orderService) {
        this.orderService = orderService;
    }

    // POST /api/orders/preview — Tính báo giá từ giá và tồn hiện tại để khách xác nhận trước khi đặt.
    @PostMapping("/preview")
    public ResponseEntity<?> previewOrder(@RequestBody CreateOrderRequest req,
            @RequestAttribute(value = AdminIdentity.ATTRIBUTE, required = false) AdminIdentity identity) {
        try {
            return ResponseEntity.ok(orderService.previewOrder(req, identity != null && "CUSTOMER".equals(identity.role()) ? identity.customerId() : null));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    // POST /api/orders — Trừ kho, kiểm tra tổng COD, ghi đơn và chi tiết trong cùng một transaction.
    @PostMapping
    public ResponseEntity<?> createOrder(@RequestBody CreateOrderRequest req,
            @RequestAttribute(value = AdminIdentity.ATTRIBUTE, required = false) AdminIdentity identity) {
        if (identity == null && (req.customerId() != null || req.userId() != null)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Khách vãng lai không được đặt hàng bằng tài khoản người khác");
        }
        if (identity != null && "CUSTOMER".equals(identity.role()) &&
                ((req.userId() != null && !req.userId().equals(identity.userId()))
                || identity.customerId() == null || !identity.customerId().equals(req.customerId()))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Không được đặt hàng bằng tài khoản người khác");
        }
        try {
            // Chuyển yêu cầu với định danh đã chuẩn hóa sang transaction tạo đơn.
            OrderResponse response = orderService.createOrder(req);
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        } catch (ResponseStatusException ex) {
            return ResponseEntity.status(ex.getStatusCode()).body(Map.of("error", ex.getReason()));
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            ex.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Không thể lưu đơn hàng. Vui lòng thử lại sau."));
        }
    }

    // GET /api/orders — Đọc danh sách đơn rồi tải các dòng hàng theo nhóm ID để ghép vào từng đơn.
    @GetMapping
    public ResponseEntity<?> getOrders(@RequestParam Long customerId) {
        try {
            return ResponseEntity.ok(orderService.getOrders(customerId));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            ex.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi lấy danh sách đơn hàng: " + ex.getMessage()));
        }
    }

    // GET /api/orders/{id} — Ghép mã hiển thị và chi tiết sản phẩm vào dữ liệu của một đơn.
    @GetMapping("/{id}")
    public ResponseEntity<?> getOrderById(@PathVariable String id) {
        try {
            Long orderId;
            if (id.startsWith("FUNI-")) {
                String[] parts = id.split("-");
                orderId = Long.parseLong(parts[parts.length - 1]);
            } else {
                orderId = Long.parseLong(id);
            }
            return ResponseEntity.ok(orderService.getOrderById(orderId));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("error", ex.getMessage()));
        }
    }

    // POST /api/orders/{id}/cancel — Chỉ hoàn tồn và lượt voucher khi cập nhật trạng thái hủy thành công.
    @PostMapping("/{id}/cancel")
    public ResponseEntity<?> cancelOrder(@PathVariable String id) {
        try {
            Long orderId;
            if (id.startsWith("FUNI-")) {
                String[] parts = id.split("-");
                orderId = Long.parseLong(parts[parts.length - 1]);
            } else {
                orderId = Long.parseLong(id);
            }
            boolean success = orderService.cancelOrder(orderId);
            if (success) {
                return ResponseEntity.ok(Map.of("message", "Đã hủy đơn hàng #" + id + " thành công.", "status", "CANCELLED"));
            } else {
                return ResponseEntity.badRequest().body(Map.of("error", "Không thể hủy đơn hàng (đơn không tồn tại hoặc đã được xử lý)."));
            }
        } catch (Exception ex) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("error", ex.getMessage()));
        }
    }
}

