package furniture.model.admin.product;

import java.math.BigDecimal;
import tools.jackson.databind.annotation.JsonDeserialize;
import furniture.util.IntegerQuantityDeserializer;

// Thông tin quản trị gửi khi thêm hoặc sửa sản phẩm.
public record SaveProductRequest(
        String name,
        Long categoryId,
        String unit,
        BigDecimal sellingPrice,
        @JsonDeserialize(using = IntegerQuantityDeserializer.class) Integer quantity,
        String description,
        String imageUrl,
        Boolean isActive
) {
}
