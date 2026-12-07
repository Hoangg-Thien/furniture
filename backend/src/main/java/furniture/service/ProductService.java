package furniture.service;

import java.util.List;
import org.springframework.stereotype.Service;

import furniture.model.ProductResponse;
import furniture.repository.ProductRepository;

// Cung cấp danh sách và chi tiết sản phẩm cho cửa hàng.
@Service
public class ProductService {

    private final ProductRepository productRepository;

    public ProductService(ProductRepository productRepository) {
        this.productRepository = productRepository;
    }

    // Lấy dữ liệu chi tiết của sản phẩm đang hoạt động.
    public java.util.Map<String, Object> getDetail(long id) {
        return productRepository.findActiveDetail(id);
    }

    // Lấy danh sách sản phẩm đang hoạt động để frontend lọc và hiển thị.
    public List<ProductResponse> getAllProducts() {
        return productRepository.findAllActiveProducts();
    }
}

