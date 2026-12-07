package furniture;

import java.util.TimeZone;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

import jakarta.annotation.PostConstruct;

// Điểm vào Spring Boot của API FuniStore.
@SpringBootApplication
public class Application {

    // Đặt múi giờ mặc định để xử lý ngày giờ theo giờ Việt Nam.
    @PostConstruct
    public void init() {
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Ho_Chi_Minh"));
    }

    // Khởi động Spring Boot và đăng ký các thành phần trong package furniture.
    public static void main(String[] args) {
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Ho_Chi_Minh"));
        SpringApplication.run(Application.class, args);
    }

}

