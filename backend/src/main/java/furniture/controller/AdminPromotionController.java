package furniture.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestAttribute;
import furniture.model.admin.AdminIdentity;
import org.springframework.web.bind.annotation.RestController;

import furniture.model.admin.promotion.CreateOrderDiscountRequest;
import furniture.model.admin.promotion.CreateProductDiscountRequest;
import furniture.model.admin.promotion.CreateProgramRequest;
import furniture.model.admin.promotion.CreateVoucherRequest;
import furniture.model.admin.promotion.UpdateVoucherRequest;
import furniture.model.admin.promotion.OrderDiscountDto;
import furniture.model.admin.promotion.ProductDiscountDto;
import furniture.model.admin.promotion.ProgramDetailResponse;
import furniture.model.admin.promotion.ProgramResponse;
import furniture.model.admin.promotion.VoucherDto;
import furniture.model.admin.promotion.VoucherCheckRequest;
import furniture.service.AdminPromotionService;
import jakarta.validation.Valid;

// API chương trình khuyến mãi, cấu hình giảm và vòng đời voucher.
@RestController
@RequestMapping("/api/admin/promotions")
@CrossOrigin(origins = "*")
public class AdminPromotionController {

    private final AdminPromotionService adminPromotionService;

    public AdminPromotionController(AdminPromotionService adminPromotionService) {
        this.adminPromotionService = adminPromotionService;
    }

    // GET /api/admin/promotions — Lấy các chương trình theo bộ lọc tên và trạng thái.
    @GetMapping
    public ResponseEntity<List<ProgramResponse>> getAllPrograms(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String status) {
        List<ProgramResponse> list = adminPromotionService.getAllPrograms(search, status);
        return ResponseEntity.ok(list);
    }

    // GET /api/admin/promotions/{id} — Tra một chương trình và báo lỗi nếu không tìm thấy.
    @GetMapping("/{id}")
    public ResponseEntity<?> getProgramById(@PathVariable Long id) {
        try {
            ProgramResponse res = adminPromotionService.getProgramById(id);
            return ResponseEntity.ok(res);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        }
    }

    // GET /api/admin/promotions/{id}/detail — Ghép chương trình với các mức giảm và voucher để mở màn chi tiết.
    @GetMapping("/{id}/detail")
    public ResponseEntity<?> getProgramDetail(@PathVariable Long id) {
        try {
            ProgramDetailResponse res = adminPromotionService.getProgramDetail(id);
            return ResponseEntity.ok(res);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        }
    }

    // POST /api/admin/promotions/vouchers/{id}/check — Chuẩn bị dữ liệu giả định rồi mô phỏng kiểm tra mã cho màn quản trị.
    @PostMapping("/vouchers/{id}/check")
    public ResponseEntity<?> checkVoucher(@PathVariable Long id, @RequestBody VoucherCheckRequest req) {
        try {
            return ResponseEntity.ok(adminPromotionService.checkVoucher(id, req));
        } catch (IllegalArgumentException | IllegalStateException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    // POST /api/admin/promotions — Kiểm tra tên, thời gian và trạng thái trước khi tạo chương trình.
    @PostMapping
    public ResponseEntity<?> createProgram(@Valid @RequestBody CreateProgramRequest req) {
        try {
            ProgramResponse created = adminPromotionService.createProgram(req);
            return ResponseEntity.status(HttpStatus.CREATED).body(created);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // PUT /api/admin/promotions/{id} — Kiểm tra cấu hình mới và giữ đúng bản ghi chương trình đang sửa.
    @PutMapping("/{id}")
    public ResponseEntity<?> updateProgram(
            @PathVariable Long id,
            @Valid @RequestBody CreateProgramRequest req) {
        try {
            ProgramResponse updated = adminPromotionService.updateProgram(id, req);
            return ResponseEntity.ok(updated);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // PUT /api/admin/promotions/{id}/status — Đổi trạng thái chương trình trong tập giá trị được hỗ trợ.
    @PutMapping("/{id}/status")
    public ResponseEntity<?> updateProgramStatus(
            @PathVariable Long id,
            @RequestParam(required = false) String status,
            @RequestBody(required = false) Map<String, String> body) {
        try {
            String newStatus = status;
            if (newStatus == null && body != null) {
                newStatus = body.get("status");
            }
            adminPromotionService.updateProgramStatus(id, newStatus);
            return ResponseEntity.ok(Map.of("message", "Cập nhật trạng thái chiến dịch thành công"));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // DELETE /api/admin/promotions/{id} — Kiểm tra các dữ liệu liên quan trước khi xóa chương trình.
    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteProgram(@PathVariable Long id) {
        try {
            adminPromotionService.deleteProgram(id);
            return ResponseEntity.ok(Map.of("message", "Đã xóa chương trình khuyến mãi thành công"));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", e.getMessage()));
        }
    }

    // -------------------------------------------------------------------------
    // Product Discounts
    // -------------------------------------------------------------------------
    @PostMapping("/{id}/product-discounts")
    public ResponseEntity<?> addProductDiscount(
            @PathVariable Long id,
            @Valid @RequestBody CreateProductDiscountRequest req) {
        try {
            ProductDiscountDto dto = adminPromotionService.addProductDiscount(id, req);
            return ResponseEntity.status(HttpStatus.CREATED).body(dto);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // DELETE /api/admin/promotions/{id}/product-discounts/{discountId} — Gỡ cấu hình giảm riêng theo sản phẩm.
    @DeleteMapping("/{id}/product-discounts/{discountId}")
    public ResponseEntity<?> deleteProductDiscount(
            @PathVariable Long id,
            @PathVariable Long discountId) {
        try {
            adminPromotionService.deleteProductDiscount(discountId);
            return ResponseEntity.ok(Map.of("message", "Đã gỡ bỏ giảm giá sản phẩm"));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // -------------------------------------------------------------------------
    // Order Discounts
    // -------------------------------------------------------------------------
    @PostMapping("/{id}/order-discounts")
    public ResponseEntity<?> addOrderDiscount(
            @PathVariable Long id,
            @Valid @RequestBody CreateOrderDiscountRequest req) {
        try {
            OrderDiscountDto dto = adminPromotionService.addOrderDiscount(id, req);
            return ResponseEntity.status(HttpStatus.CREATED).body(dto);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // DELETE /api/admin/promotions/{id}/order-discounts/{discountId} — Gỡ cấu hình giảm theo giá trị đơn.
    @DeleteMapping("/{id}/order-discounts/{discountId}")
    public ResponseEntity<?> deleteOrderDiscount(
            @PathVariable Long id,
            @PathVariable Long discountId) {
        try {
            adminPromotionService.deleteOrderDiscount(discountId);
            return ResponseEntity.ok(Map.of("message", "Đã gỡ bỏ chiết khấu bậc đơn hàng"));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // -------------------------------------------------------------------------
    // Vouchers
    // -------------------------------------------------------------------------
    @GetMapping("/vouchers")
    public ResponseEntity<List<VoucherDto>> getAllVouchers(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String status) {
        List<VoucherDto> list = adminPromotionService.getAllVouchers(search, status);
        return ResponseEntity.ok(list);
    }

    // POST /api/admin/promotions/{id}/vouchers — Kiểm tra kiểu và ràng buộc mã trước khi ghi voucher mới.
    @PostMapping("/{id}/vouchers")
    public ResponseEntity<?> createVoucher(@PathVariable Long id, @Valid @RequestBody CreateVoucherRequest req) {
        try {
            VoucherDto created = adminPromotionService.createVoucher(id, req);
            return ResponseEntity.status(HttpStatus.CREATED).body(created);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // POST /api/admin/promotions/{id}/vouchers/order-examples — Tạo các mẫu voucher theo giá trị đơn cho chương trình đã chọn.
    @PostMapping("/{id}/vouchers/order-examples")
    public ResponseEntity<?> createOrderVoucherExamples(@PathVariable Long id) {
        try {
            return ResponseEntity.ok(Map.of("created", adminPromotionService.createOrderVoucherExamples(id)));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    // PUT /api/admin/promotions/vouchers/{voucherId} — Cập nhật cấu hình của voucher còn đủ điều kiện chỉnh sửa.
    @PutMapping("/vouchers/{voucherId}")
    public ResponseEntity<?> updateVoucher(@PathVariable Long voucherId, @RequestBody Map<String, Object> body) {
        try {
            if (body.containsKey("code") && body.get("code") != null && !body.get("code").toString().isBlank()) {
                String code = (String) body.get("code");
                java.math.BigDecimal discountPercent = body.get("discountPercent") != null ? new java.math.BigDecimal(body.get("discountPercent").toString()) : null;
                java.math.BigDecimal minimumAmount = body.get("minimumAmount") != null ? new java.math.BigDecimal(body.get("minimumAmount").toString()) : null;
                java.math.BigDecimal maximumDiscount = body.get("maximumDiscount") != null && !body.get("maximumDiscount").toString().isBlank() ? new java.math.BigDecimal(body.get("maximumDiscount").toString()) : null;
                Integer quantity = body.get("quantity") != null ? Integer.valueOf(body.get("quantity").toString()) : null;
                java.time.LocalDateTime startDate = body.get("startDate") != null && !body.get("startDate").toString().isBlank() ? java.time.LocalDateTime.parse(body.get("startDate").toString().replace(" ", "T")) : null;
                java.time.LocalDateTime endDate = body.get("endDate") != null && !body.get("endDate").toString().isBlank() ? java.time.LocalDateTime.parse(body.get("endDate").toString().replace(" ", "T")) : null;
                String status = (String) body.get("status");
                String voucherType = (String) body.get("voucherType");
                Long productId = body.get("productId") != null ? Long.valueOf(body.get("productId").toString()) : null;
                String customerTier = (String) body.get("customerTier");
                CreateVoucherRequest req = new CreateVoucherRequest(code, discountPercent, minimumAmount, maximumDiscount, quantity, startDate, endDate, status, voucherType, productId, customerTier);
                return ResponseEntity.ok(adminPromotionService.updateVoucher(voucherId, req));
            } else {
                java.math.BigDecimal discountPercent = body.get("discountPercent") != null ? new java.math.BigDecimal(body.get("discountPercent").toString()) : null;
                java.math.BigDecimal minimumAmount = body.get("minimumAmount") != null ? new java.math.BigDecimal(body.get("minimumAmount").toString()) : null;
                java.math.BigDecimal maximumDiscount = body.get("maximumDiscount") != null && !body.get("maximumDiscount").toString().isBlank() ? new java.math.BigDecimal(body.get("maximumDiscount").toString()) : null;
                Integer quantity = body.get("quantity") != null ? Integer.valueOf(body.get("quantity").toString()) : null;
                String status = (String) body.get("status");
                UpdateVoucherRequest req = new UpdateVoucherRequest(discountPercent, minimumAmount, maximumDiscount, quantity, status);
                return ResponseEntity.ok(adminPromotionService.updateVoucher(voucherId, req));
            }
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", ex.getMessage()));
        }
    }

    // POST /api/admin/promotions/vouchers/{voucherId}/replace — Thực hiện thay mã bằng voucher mới trong cùng transaction.
    @PostMapping("/vouchers/{voucherId}/replace")
    public ResponseEntity<?> replaceVoucher(@PathVariable Long voucherId, @Valid @RequestBody CreateVoucherRequest req) {
        try {
            return ResponseEntity.status(HttpStatus.CREATED).body(adminPromotionService.replaceVoucher(voucherId, req));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", ex.getMessage()));
        }
    }

    // GET /api/admin/promotions/vouchers/{voucherId}/orders — Trả những đơn có liên kết với voucher đang xem.
    @GetMapping("/vouchers/{voucherId}/orders")
    public ResponseEntity<?> voucherOrders(@PathVariable Long voucherId) {
        try {
            return ResponseEntity.ok(adminPromotionService.getVoucherOrders(voucherId));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    // PUT /api/admin/promotions/vouchers/{voucherId}/status — Áp dụng điều kiện chuyển trạng thái cho voucher.
    @PutMapping("/vouchers/{voucherId}/status")
    public ResponseEntity<?> updateVoucherStatus(
            @PathVariable Long voucherId,
            @RequestParam(required = false) String status,
            @RequestBody(required = false) Map<String, String> body,
            @RequestAttribute(value = AdminIdentity.ATTRIBUTE, required = false) AdminIdentity identity) {
        try {
            String newStatus = status;
            if (newStatus == null && body != null) {
                newStatus = body.get("status");
            }
            if (identity != null && "STAFF".equals(identity.role()) && !"INACTIVE".equalsIgnoreCase(newStatus == null ? "" : newStatus.trim())) {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Chỉ admin được kích hoạt voucher"));
            }
            adminPromotionService.updateVoucherStatus(voucherId, newStatus);
            return ResponseEntity.ok(Map.of("message", "Đã cập nhật trạng thái voucher"));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", e.getMessage()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // DELETE /api/admin/promotions/vouchers/{voucherId} — Chọn cách xóa phù hợp với lịch sử và các tham chiếu tới voucher.
    @DeleteMapping("/vouchers/{voucherId}")
    public ResponseEntity<?> deleteVoucher(@PathVariable Long voucherId) {
        try {
            boolean archived = adminPromotionService.deleteVoucher(voucherId);
            return ResponseEntity.ok(Map.of("archived", archived, "message", archived
                    ? "Đã vô hiệu hóa voucher; lịch sử đơn hàng được giữ nguyên"
                    : "Đã xóa vĩnh viễn voucher chưa từng sử dụng"));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", e.getMessage()));
        }
    }
}
