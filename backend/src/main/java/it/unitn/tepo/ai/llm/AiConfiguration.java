package it.unitn.tepo.ai.llm;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

// Client LLM sempre registrato: senza configurazione l'assistente resta
// rule-based, con configurazione da UI o ambiente usa il provider senza riavvio.
@Configuration
@EnableConfigurationProperties(AiProviderProperties.class)
public class AiConfiguration {

    @Bean
    @ConditionalOnMissingBean(LlmClient.class)
    public LlmClient llmClient(AiProviderProperties props, AiConfigService configService,
                               ObjectMapper objectMapper) {
        return new OpenAiCompatibleClient(props, configService, objectMapper);
    }
}
