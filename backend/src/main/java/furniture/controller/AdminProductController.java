package furniture.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import furniture.model.admin.PageResponse;
import furniture.model.admin.AdminIdentity;
import furniture.model.admin.product.ImportProductsRequest;
import furniture.model.admin.product.ImportProductsResponse;
import furniture.model.admin.product.ProductDetailDto;
import furniture.model.admin.product.ProductImageDto;
import furniture.model.admin.product.ProductSummaryDto;
import furniture.model.admin.product.SaveProductRequest;
import furniture.service.AdminProductService;

// API sản phẩm, cập nhật nội dung, album và nhật ký thay đổi.
@RestController
@RequestMapping("/api/admin/products")
@CrossOrigin(origins = "*")
public class AdminProductController {

    private final AdminProductService adminProductService;

    public AdminProductController(AdminProductService adminProductService) {
        this.adminProductService = adminProductService;
    }

    // GET /api/admin/products — Trả danh sách sản phẩm theo phạm vi truy vấn của màn hình.
    @GetMapping
    public ResponseEntity<PageResponse<ProductSummaryDto>> getProducts(
            @RequestParam(required = false) Long categoryId,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) Boolean lowStock,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {

        Boolean isActive = null;
        if ("ACTIVE".equalsIgnoreCase(status)) {
            isActive = true;
        } else if ("INACTIVE".equalsIgnoreCase(status) || "HIDDEN".equalsIgnoreCase(status)) {
            isActive = false;
        }

        PageResponse<ProductSummaryDto> response = adminProductService.searchProducts(
                categoryId, search, lowStock, isActive, page, size
        );
        return ResponseEntity.ok(response);
    }

    // GET /api/admin/products/{id} — Đọc dữ liệu chi tiết để hiển thị hoặc làm đầu vào cho thao tác quản trị.
    @GetMapping("/{id}")
    public ResponseEntity<?> getProductDetail(@PathVariable Long id) {
        try {
            ProductDetailDto detail = adminProductService.getProductDetail(id);
            return ResponseEntity.ok(detail);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        }
    }

    // POST /api/admin/products — Xác thực dữ liệu rồi tạo sản phẩm và ghi nhận thay đổi.
    @PostMapping
    public ResponseEntity<?> createProduct(@RequestBody SaveProductRequest req, @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity identity) {
        try {
            ProductDetailDto created = adminProductService.createProduct(req, identity.userId());
            return ResponseEntity.status(HttpStatus.CREATED).body(created);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi tạo sản phẩm: " + e.getMessage()));
        }
    }

    // POST /api/admin/products/import — Nhập hàng loạt sản phẩm từ dữ liệu file Excel.
    @PostMapping("/import")
    public ResponseEntity<?> importProducts(
            @RequestBody ImportProductsRequest req,
            @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity identity) {
        try {
            ImportProductsResponse result = adminProductService.importProducts(req, identity.userId());
            if (result.importedCount() == 0 && !result.errors().isEmpty()) {
                return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(result);
            }
            return ResponseEntity.status(HttpStatus.CREATED).body(result);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi nhập danh sách sản phẩm: " + e.getMessage()));
        }
    }

    // PUT /api/admin/products/{id} — Ghi thay đổi sản phẩm và lưu chênh lệch so với bản trước khi sửa.
    @PutMapping("/{id}")
    public ResponseEntity<?> updateProduct(@PathVariable Long id, @RequestBody SaveProductRequest req, @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity identity) {
        try {
            ProductDetailDto updated = adminProductService.updateProduct(id, req, identity.userId());
            return ResponseEntity.ok(updated);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi cập nhật sản phẩm: " + e.getMessage()));
        }
    }

    // PUT /api/admin/products/{id}/content — Nhận nhóm trường nội dung của sản phẩm.
    @PutMapping("/{id}/content")
    public ResponseEntity<?> updateContent(@PathVariable Long id, @RequestBody Map<String, Object> body, @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity identity) {
        try {
            return ResponseEntity.ok(adminProductService.updateProductContent(id, body, identity.userId()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // PUT /api/admin/products/{id}/toggle-status — Đổi trạng thái bán và ghi vào nhật ký sản phẩm.
    @PutMapping("/{id}/toggle-status")
    public ResponseEntity<?> toggleProductStatus(@PathVariable Long id, @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity identity) {
        try {
            boolean newActive = adminProductService.toggleProductStatus(id, identity.userId());
            return ResponseEntity.ok(Map.of(
                    "message", newActive ? "Đã bật hiển thị sản phẩm công khai" : "Đã tạm ẩn sản phẩm khỏi cửa hàng",
                    "isActive", newActive
            ));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi đổi trạng thái: " + e.getMessage()));
        }
    }

    // POST /api/admin/products/{id}/images — Nhận file ảnh multipart và lựa chọn ảnh chính.
    @PostMapping(value = "/{id}/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> uploadImages(
            @PathVariable Long id,
            @RequestParam("files") List<MultipartFile> files,
            @RequestParam(defaultValue = "false") boolean makePrimary,
            @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity identity) {
        try {
            List<ProductImageDto> images = adminProductService.uploadProductImages(id, files, identity.userId(), makePrimary);
            return ResponseEntity.ok(images);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi tải ảnh: " + e.getMessage()));
        }
    }

    // POST /api/admin/products/{id}/images/url — Nhận URL ảnh thay cho tệp tải lên.
    @PostMapping("/{id}/images/url")
    public ResponseEntity<?> addImageUrl(
            @PathVariable Long id,
            @RequestBody Map<String, String> body,
            @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity identity) {
        try {
            String imageUrl = body.get("imageUrl");
            List<ProductImageDto> images = adminProductService.addDirectImageUrl(id, imageUrl, identity.userId());
            return ResponseEntity.ok(images);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi thêm link ảnh: " + e.getMessage()));
        }
    }

    // PUT /api/admin/products/{id}/images/{imageId}/set-primary — Đổi ảnh đại diện trong album và ghi lịch sử thay đổi.
    @PutMapping("/{id}/images/{imageId}/set-primary")
    public ResponseEntity<?> setPrimaryImage(@PathVariable Long id, @PathVariable Long imageId, @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity identity) {
        try {
            adminProductService.setPrimaryImage(id, imageId, identity.userId());
            return ResponseEntity.ok(Map.of("message", "Đã đặt làm ảnh đại diện chính"));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi đổi ảnh chính: " + e.getMessage()));
        }
    }

    // DELETE /api/admin/products/{id}/images/{imageId} — Nhận ID sản phẩm và ID ảnh cần gỡ khỏi album.
    @DeleteMapping("/{id}/images/{imageId}")
    public ResponseEntity<?> deleteImage(@PathVariable Long id, @PathVariable Long imageId, @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity identity) {
        try {
            adminProductService.deleteProductImage(id, imageId, identity.userId());
            return ResponseEntity.ok(Map.of("message", "Đã xóa ảnh thành công"));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi xóa ảnh: " + e.getMessage()));
        }
    }
    // GET /api/admin/products/{id}/audit-log — Nhận ID sản phẩm và mốc phân trang của nhật ký.
    @GetMapping("/{id}/audit-log")
    public ResponseEntity<?> getAuditLog(@PathVariable Long id, @RequestParam(required = false) Long beforeId) {
        try {
            return ResponseEntity.ok(adminProductService.getProductAuditLog(id, beforeId));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }
}
