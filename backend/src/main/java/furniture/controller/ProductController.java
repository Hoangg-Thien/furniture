package furniture.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import furniture.model.ProductResponse;
import furniture.service.ProductService;

// API danh sách và chi tiết sản phẩm công khai.
@RestController
@RequestMapping("/api/products")
@CrossOrigin(origins = "*")
public class ProductController {

    private final ProductService productService;

    public ProductController(ProductService productService) {
        this.productService = productService;
    }

    // GET /api/products/{id} — Trả dữ liệu chi tiết hoặc phản hồi lỗi nếu không tìm thấy sản phẩm.
    @GetMapping("/{id}")
    public ResponseEntity<?> getDetail(@org.springframework.web.bind.annotation.PathVariable long id) {
        var detail = productService.getDetail(id);
        return detail == null ? ResponseEntity.notFound().build() : ResponseEntity.ok(detail);
    }

    // GET /api/products — Trả danh sách sản phẩm theo phạm vi truy vấn của màn hình.
    @GetMapping
    public ResponseEntity<?> getProducts() {
        try {
            List<ProductResponse> products = productService.getAllProducts();
            return ResponseEntity.ok(products);
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("error", e.getMessage(), "type", e.getClass().getName()));
        }
    }
}

