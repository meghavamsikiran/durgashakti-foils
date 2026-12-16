package com.durgashakti.auth;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;

@SpringBootApplication(scanBasePackages = {"com.durgashakti.auth", "com.durgashakti.common"})
@EntityScan(basePackages = {"com.durgashakti.auth.entity", "com.durgashakti.common.entity"})
@EnableJpaRepositories(basePackages = {"com.durgashakti.auth.repository"})
public class AuthServiceApplication {

    public static void main(String[] args) {
        SpringApplication.run(AuthServiceApplication.class, args);
    }
}
